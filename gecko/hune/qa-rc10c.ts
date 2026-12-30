// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: the top bar, compact layout, extensions and
// favicons after Thomas's test of RC9 (docs/prd-rc10.md, agent C).
//   urlbar-outline     the address field's results, in the top bar and in
//                      Ctrl+T's field: one outline round the field and its
//                      results (same edges, colour, rounding), no focus
//                      ring cut where the results begin (C4); Ctrl+T's field
//                      42 % wide, 48 px high (C4).
//   compact-restore    the saved layout (compact, address position, top bar,
//                      sidebar side, night, icons only) is on a window from
//                      its first frame, never the default one; the address
//                      field takes the focus at once; the launch window got
//                      the same early layout (#125).
//   compact-start      off, icons only and sidebar hidden: the first bookmark
//                      starts at the page card; with the sidebar hidden no
//                      sidebar button and the bar's first button at the
//                      window's edge (C3).
//   reload-place       Settings' reload button: on the left, in the address
//                      field on hover (focus), hidden (C3).
//   icons-motion       icons only in and out: the sidebar's width passes
//                      through widths between the two, then settles (C2);
//                      no tab words show while it slides (RC11, B1).
//   compact-quick-switch  icons only, full and compact switched within a
//                      fraction of a second, sidebar on either side: the
//                      width the sidebar peeks at (--hune-sb-w) is the one of
//                      the mode it ended in, within 400 ms (#216).
//   extensions-unpinned  an extension whose manifest asks for the toolbar
//                      lands in the extensions panel (E1).
//   bookmark-icons     a nameless bookmark is a square; at night a dark icon
//                      sits on the light plate and a light one has none (E3,
//                      E4).

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import {
  type Finding,
  finding,
  OUT,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
};

const THEME = "browser-features/chrome/common/hune-theme";

type M = Session["m"];

async function run<T>(m: M, script: string, args: unknown[] = []): Promise<T> {
  return await m.executeScript(script, args) as T;
}

async function shot(m: M, name: string): Promise<void> {
  try {
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await Deno.writeFile(
      path.join(OUT, "shots", `${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
  } catch (e) {
    // A shot is evidence, not the check: said, not failed.
    console.warn(`[qa] shot ${name} not written: ${e}`);
  }
}

async function withHune(
  bin: string,
  prefs: Record<string, string | number | boolean>,
  fn: (s: Session) => Promise<void>,
): Promise<void> {
  const s = await start(bin, { prefs: { ...QUIET, ...prefs } });
  try {
    await s.m.setContext("chrome");
    await sleep(3000);
    await fn(s);
  } finally {
    await quit(s);
  }
}

const KEY = `
  const [key, code, vk, mods] = arguments;
  window.focus();
  gBrowser.selectedBrowser.focus();
  const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
  if (!tip.beginInputTransactionForTests(window)) return false;
  const mk = (k, c, v) => new KeyboardEvent("", { key: k, code: c, keyCode: v });
  const held = [];
  if (mods.includes("ctrl")) held.push(mk("Control", "ControlLeft", KeyboardEvent.DOM_VK_CONTROL));
  const k = mk(key, code, KeyboardEvent["DOM_VK_" + vk]);
  for (const h of held) tip.keydown(h);
  tip.keydown(k); tip.keyup(k);
  for (const h of held.reverse()) tip.keyup(h);
  return true;
`;

interface Edge {
  box: [number, number, number, number];
  outline: string;
  left: string;
  top: number;
  radius: number;
}

interface Outline {
  open: boolean;
  launcher: boolean;
  field: Edge;
  view: Edge | null;
  win: number;
}

const OUTLINE = `
  const u = document.getElementById("urlbar");
  const read = (e) => {
    if (!e) return null;
    const r = e.getBoundingClientRect(); const c = getComputedStyle(e);
    return { box: [r.left, r.top, r.right, r.bottom], outline: c.outlineStyle,
      left: c.borderLeftWidth + " " + c.borderLeftColor, top: parseFloat(c.borderTopWidth) || 0,
      radius: parseFloat(c.borderBottomLeftRadius) || 0 };
  };
  const view = u.querySelector(".urlbarView-background");
  return { open: u.hasAttribute("open"), launcher: document.documentElement.hasAttribute("hune-launcher"),
    field: read(u.querySelector(".urlbar-background")),
    view: view && view.getBoundingClientRect().height ? read(view) : null, win: innerWidth };
`;

/** C4: one outline round the field and its results. */
export async function checkUrlbarOutline(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown, where = "topbar.css") =>
    f.push(
      finding(
        "urlbar-outline",
        what,
        JSON.stringify(got),
        "visible bug",
        `hune/chrome/theme/${where}`,
      ),
    );
  const judge = (tag: string, o: Outline, where: string) => {
    d[tag] = o;
    if (!o.open || !o.view) {
      bad(`${tag}: the results did not open`, o, where);
      return;
    }
    const { field, view } = o;
    if (field.outline !== "none") {
      bad(
        `${tag}: the field keeps a focus ring the results' box cuts`,
        o,
        where,
      );
    }
    if (
      Math.abs(field.box[0] - view.box[0]) > 1 ||
      Math.abs(field.box[2] - view.box[2]) > 1
    ) {
      bad(`${tag}: the field's and the results' sides are not one edge`, o);
    }
    if (field.left !== view.left) {
      bad(`${tag}: the field's line and the results' line differ`, o);
    }
    if (view.top !== 0) {
      bad(`${tag}: the results' box draws a line across the field`, o);
    }
    if (Math.abs(field.radius - view.radius) > 0.5) {
      bad(`${tag}: the field and the results are not rounded alike`, o);
    }
  };
  await withHune(bin, { "hune.theme.mode": "night" }, async ({ m }) => {
    await run(
      m,
      `gURLBar.focus(); gURLBar.value = "doc"; gURLBar.startQuery({ searchString: "doc" }); return true;`,
    );
    await sleep(1500);
    judge("topBar", await run<Outline>(m, OUTLINE), "topbar.css");
    await run(
      m,
      `gURLBar.view.close(); gURLBar.handleRevert?.(); gBrowser.selectedBrowser.focus(); return true;`,
    );
    await sleep(600);
    await run(m, KEY, ["t", "KeyT", "T", ["ctrl"]]);
    await sleep(1200);
    const empty = await run<Outline>(m, OUTLINE);
    d.launcherEmpty = empty;
    if (!empty.launcher) {
      bad("Ctrl+T did not open the quick search field", empty, "misc.css");
      return;
    }
    const width = empty.field.box[2] - empty.field.box[0];
    const height = empty.field.box[3] - empty.field.box[1];
    if (
      width > Math.max(440, 0.42 * empty.win) + 2 || height > 49 ||
      empty.field.outline !== "none"
    ) {
      bad(
        "Ctrl+T's field is larger than 42 % by 48 px, or ringed in the focus colour",
        { width, height, empty },
        "misc.css",
      );
    }
    await run(
      m,
      `gURLBar.value = "doc"; gURLBar.startQuery({ searchString: "doc" }); return true;`,
    );
    await sleep(1500);
    judge("launcher", await run<Outline>(m, OUTLINE), "misc.css");
  });
}

const START = `
  const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return b.width && b.height ? { l: b.left, r: b.right } : null; };
  const nav = [...document.querySelectorAll("#nav-bar toolbarbutton, #nav-bar toolbaritem")]
    .filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.top < 60; })
    .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
  return { card: r(document.getElementById("tabbrowser-tabbox")),
    mark: [...document.querySelectorAll("#PersonalToolbar toolbarbutton.bookmark-item")].map(r).find(Boolean) ?? null,
    sidebarButton: r(document.getElementById("sidebar-button")),
    first: nav.length ? { id: nav[0].id, ...r(nav[0]) } : null,
    icons: !document.getElementById("tabbrowser-tabs").hasAttribute("expanded"),
    compact: document.documentElement.getAttribute("hune-compact") + "/" + document.documentElement.getAttribute("hune-compact-mode") };
`;

interface Start {
  card: { l: number; r: number } | null;
  mark: { l: number; r: number } | null;
  sidebarButton: { l: number; r: number } | null;
  first: { id: string; l: number; r: number } | null;
  icons: boolean;
  compact: string;
}

/** C3: the bookmarks bar and the top bar start where the layout does. */
export async function checkCompactStart(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  await withHune(
    bin,
    { "browser.toolbars.bookmarks.visibility": "always" },
    async ({ m }) => {
      await run(
        m,
        `return PlacesUtils.bookmarks.insert({ parentGuid: PlacesUtils.bookmarks.toolbarGuid, url: "https://example.com/", title: "Example" }).then(() => true);`,
      );
      const modes: [string, boolean, string, boolean][] = [
        ["off", false, "left", false],
        ["icons", false, "left", true],
        ["sidebar hidden", true, "left", false],
      ];
      for (const [tag, enabled, mode, icons] of modes) {
        await run(
          m,
          `const [enabled, mode, icons] = arguments;
           Services.prefs.setBoolPref("hune.compact.enabled", false);
           const s = SidebarController.getUIState();
           return SidebarController.updateUIState({ ...s, launcherExpanded: !icons }).then(() => {
             Services.prefs.setStringPref("hune.compact.mode", mode);
             Services.prefs.setBoolPref("hune.compact.enabled", enabled);
             return true;
           });`,
          [enabled, mode, icons],
        );
        await sleep(1500);
        const g = await run<Start>(m, START);
        d[tag] = g;
        const bad = (what: string, where: string) =>
          f.push(
            finding(
              "compact-start",
              `${tag}: ${what}`,
              JSON.stringify(g),
              "visible bug",
              where,
            ),
          );
        if (!g.card || !g.mark) {
          bad("no page card or bookmark to measure", `${THEME}/topbar.ts`);
          continue;
        }
        if (Math.abs(g.mark.l - g.card.l) > 2) {
          bad(
            `the first bookmark starts at ${
              Math.round(g.mark.l)
            } px, not at the page card (${Math.round(g.card.l)} px)`,
            `${THEME}/topbar.ts`,
          );
        }
        if (enabled) {
          if (g.sidebarButton) {
            bad(
              "the sidebar button stays with the sidebar hidden",
              "hune/chrome/theme/topbar.css",
            );
          }
          if (!g.first || g.first.l > g.card.l + 2) {
            bad(
              "the top bar's first button does not start at the window's edge",
              "hune/chrome/theme/topbar.css",
            );
          }
        }
      }
    },
  );
}

/** C3: Settings' reload button place. */
export async function checkReloadPlace(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  await withHune(bin, {}, async ({ m }) => {
    const want: Record<string, [boolean, boolean]> = {
      left: [true, false],
      urlbar: [false, true],
      hidden: [false, false],
    };
    for (const [place, [left, inField]] of Object.entries(want)) {
      const got = await run<{
        left: boolean;
        inField: boolean;
        attr: string;
        icon: { w: number; h: number; src: string; loaded: boolean };
      }>(
        m,
        `Services.prefs.setStringPref("hune.topbar.reload", arguments[0]);
         gURLBar.focus();
         const shown = (e) => !!e && e.getBoundingClientRect().width > 0;
         return new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => {
           const out = { left: shown(document.getElementById("stop-reload-button")),
             inField: shown(document.getElementById("hune-urlbar-reload")),
             attr: document.documentElement.getAttribute("hune-reload") };
           // RC11 B6: the icon in the field, its box and its image.
           const img = document.querySelector("#hune-urlbar-reload > .urlbar-icon");
           const r = img?.getBoundingClientRect();
           const src = img
             ? /url\\("?([^")]+)"?\\)/.exec(getComputedStyle(img).listStyleImage)?.[1] ?? ""
             : "";
           out.icon = { w: Math.round(r?.width ?? 0), h: Math.round(r?.height ?? 0), src, loaded: false };
           gBrowser.selectedBrowser.focus();
           if (!src) return ok(out);
           const probe = new Image();
           probe.src = src;
           probe.decode().then(() => { out.icon.loaded = true; }, () => {}).then(() => ok(out));
         })));`,
        [place],
      );
      d[place] = got;
      if (got.left !== left || got.inField !== inField) {
        f.push(
          finding(
            "reload-place",
            `"${place}": the reload button is ${
              got.left ? "on the left" : got.inField ? "in the field" : "hidden"
            }`,
            JSON.stringify(got),
            "visible bug",
            `${THEME}/reload.ts`,
          ),
        );
      }
      if (
        place === "urlbar" &&
        (!got.icon?.loaded || got.icon.w < 12 || got.icon.h < 12)
      ) {
        f.push(
          finding(
            "reload-place",
            "RC11 B6: the reload button in the field has no icon",
            JSON.stringify(got.icon),
            "visible bug",
            "hune/chrome/theme/topbar.css",
          ),
        );
      }
    }
    // The page offers the three places.
    const page = Deno.readTextFileSync(
      new URL("./chrome/pages/settings.js", import.meta.url),
    );
    if (!/pref: "hune\.topbar\.reload"/.test(page)) {
      f.push(
        finding(
          "reload-place",
          "Settings has no reload button row",
          "",
          "visible bug",
          "hune/chrome/pages/settings.js",
        ),
      );
    }
  });
}

/** C2: icons only slides in and out. */
export async function checkIconsMotion(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  await withHune(bin, { "hune.ui.animationMs": 320 }, async ({ m }) => {
    for (const icons of [true, false]) {
      // RC11 (B1): each frame also notes whether a tab's words are squeezed
      // while the width slides, and whether Firefox's view transition, which
      // stretched a snapshot of the labels, runs. RC14 (U1): the words stay
      // drawn while the width slides, laid out at their final width (the
      // sliding edge uncovers them): squeezed is a width that is not that.
      const sampled = await run<{ widths: number[]; squashed: number[] }>(
        m,
        `const icons = arguments[0];
         const box = document.getElementById("sidebar-container");
         const widths = [Math.round(box.getBoundingClientRect().width)];
         const words = [];
         const root = document.documentElement;
         const s = SidebarController.getUIState();
         SidebarController.updateUIState({ ...s, launcherExpanded: !icons });
         return new Promise((ok) => {
           const t0 = performance.now();
           const step = () => {
             const w = Math.round(box.getBoundingClientRect().width);
             widths.push(w);
             const label = box.querySelector(".tabbrowser-tab:not([hidden]) .tab-label-container");
             const lw = label ? Math.round(label.getBoundingClientRect().width) : 0;
             const shown = lw > 0 && Number(getComputedStyle(label).opacity) > 0.05;
             words.push({ w, lw, shown, motion: root.hasAttribute("hune-icons-motion"), vt: !!document.activeViewTransition });
             if (performance.now() - t0 < 700) requestAnimationFrame(step);
             else {
               const end = words[words.length - 1].lw;
               ok({ widths, squashed: words.filter((x) => x.vt || (x.motion && x.shown && Math.abs(x.lw - end) > 1)).map((x) => x.w) });
             }
           };
           requestAnimationFrame(step);
         });`,
        [icons],
      );
      const trace = sampled.widths;
      const tag = icons ? "in" : "out";
      d[tag] = sampled;
      if (sampled.squashed.length) {
        f.push(
          finding(
            "icons-motion",
            `icons only ${tag}: tab words are squeezed while the width slides (or Firefox's snapshot transition runs), at ${
              sampled.squashed.join(", ")
            } px`,
            JSON.stringify(sampled),
            "visible bug",
            "hune/chrome/theme/compact.css",
          ),
        );
      }
      const from = trace[0];
      const to = trace[trace.length - 1];
      const between = trace.filter((w) =>
        w > Math.min(from, to) + 4 && w < Math.max(from, to) - 4
      );
      if (Math.abs(from - to) < 20) {
        f.push(
          finding(
            "icons-motion",
            `icons only ${tag}: the sidebar's width did not change`,
            JSON.stringify(trace),
            "visible bug",
            `${THEME}/icons-motion.ts`,
          ),
        );
      } else if (between.length < 2) {
        f.push(
          finding(
            "icons-motion",
            `icons only ${tag}: the width jumps from ${from} to ${to} px with no motion`,
            JSON.stringify(trace),
            "visible bug",
            `${THEME}/icons-motion.ts`,
          ),
        );
      }
      await sleep(600);
    }
  });
}

const QUICK = `return (async () => {
  const [side, startIcons, first, gap] = arguments;
  const wait = (t) => new Promise((r) => setTimeout(r, t));
  const root = document.documentElement;
  const box = document.getElementById("sidebar-container");
  const p = Services.prefs;
  const ui = (icons) =>
    SidebarController.updateUIState({ ...SidebarController.getUIState(), launcherExpanded: !icons });
  const sbw = () => parseFloat(root.style.getPropertyValue("--hune-sb-w")) || 0;
  p.setBoolPref("sidebar.position_start", side === "left");
  p.setStringPref("hune.compact.mode", "left");
  p.setBoolPref("hune.compact.enabled", false);
  await ui(true); await wait(900);
  const icons = Math.round(box.getBoundingClientRect().width);
  await ui(false); await wait(900);
  const full = Math.round(box.getBoundingClientRect().width);
  await ui(startIcons); await wait(900);
  const expected = startIcons ? full : icons;
  const samples = [];
  const t0 = performance.now();
  const timer = setInterval(() => samples.push({
    t: Math.round(performance.now() - t0), w: sbw(),
    compact: root.getAttribute("hune-compact") === "true",
    motion: root.hasAttribute("hune-icons-motion"),
  }), 16);
  const compact = () => p.setBoolPref("hune.compact.enabled", true);
  if (first === "compact") { compact(); await wait(gap); await ui(!startIcons); }
  else { const done = ui(!startIcons); await wait(gap); compact(); await done; }
  await wait(1500);
  clearInterval(timer);
  const compactAt = samples.find((s) => s.compact)?.t ?? null;
  let last = samples.length;
  while (last > 0 && Math.abs(samples[last - 1].w - expected) <= 2) last--;
  const correctAt = last < samples.length ? samples[last].t : null;
  p.setBoolPref("hune.compact.enabled", false);
  return { icons, full, expected, final: sbw(), compactAt, correctAt,
    card: Math.round(document.getElementById("tabbrowser-tabbox")?.getBoundingClientRect().left ?? -1) };
})();`;

/** #216: a quick switch of icons only, full and compact leaves the width right. */
export async function checkCompactQuickSwitch(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  await withHune(bin, { "hune.ui.animationMs": 320 }, async ({ m }) => {
    for (const side of ["left", "right"]) {
      for (const startIcons of [true, false]) {
        for (const first of ["compact", "ui"]) {
          const tag = `${side}-${startIcons ? "icons" : "full"}-${first}`;
          const got = await run<{
            icons: number;
            full: number;
            expected: number;
            final: number;
            compactAt: number | null;
            correctAt: number | null;
          }>(m, QUICK, [side, startIcons, first, 40]);
          d[tag] = got;
          const bad = (what: string) =>
            f.push(
              finding(
                "compact-quick-switch",
                `${tag}: ${what}`,
                JSON.stringify(got),
                "visible bug",
                `${THEME}/icons-motion.ts`,
              ),
            );
          if (got.compactAt === null) {
            bad("compact mode never applied");
          } else if (Math.abs(got.final - got.expected) > 2) {
            bad(
              `--hune-sb-w is ${got.final} px, the mode's width is ${got.expected} px`,
            );
          } else if (
            got.correctAt === null || got.correctAt > got.compactAt + 400
          ) {
            bad(
              `--hune-sb-w took until ${got.correctAt} ms to match the mode (compact from ${got.compactAt} ms)`,
            );
          }
          await sleep(500);
        }
      }
    }
  });
}

const PLATE = `return (async () => {
  const [scale] = arguments;
  const wait = (t) => new Promise((r) => setTimeout(r, t));
  const root = document.documentElement;
  const svg = (body) => "data:image/svg+xml," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16'>" + body + "</svg>");
  const ICONS = {
    disc: svg("<circle cx='8' cy='8' r='8' fill='black'/><path d='M8 4.5 12 11.5 4 11.5Z' fill='white'/>"),
    black: svg("<rect width='16' height='16' fill='black'/>"),
    glyph: svg("<path d='M8 3 13 12 3 12Z' fill='black'/>"),
  };
  if (!window.__plateTabs) {
    window.__plateTabs = {};
    for (const [name, icon] of Object.entries(ICONS)) {
      const t = gBrowser.addTrustedTab("about:blank", { inBackground: true });
      gBrowser.setIcon(t, icon);
      window.__plateTabs[name] = t;
    }
    await wait(1500);
  }
  Services.prefs.setStringPref("layout.css.devPixelsPerPx", String(scale));
  const out = { scale, tabs: {} };
  for (const icons of [false, true]) {
    await SidebarController.updateUIState({ ...SidebarController.getUIState(), launcherExpanded: !icons });
    await wait(1000);
    for (const [name, t] of Object.entries(window.__plateTabs)) {
      const img = t.querySelector(".tab-icon-image");
      const label = t.querySelector(".tab-label");
      const read = () => {
        const i = img.getBoundingClientRect(), tb = t.getBoundingClientRect();
        const l = label?.getBoundingClientRect();
        return { icon: [i.left, i.top, i.width, i.height], mid: (i.left + i.right) / 2 - (tb.left + tb.right) / 2,
          title: l && l.width ? l.left : null };
      };
      const marked = t.hasAttribute("hune-dark-icon");
      const shadow = getComputedStyle(img).boxShadow;
      const withIt = read();
      let without = withIt;
      if (marked) { t.removeAttribute("hune-dark-icon"); without = read(); t.setAttribute("hune-dark-icon", ""); }
      out.tabs[name + (icons ? "-icons" : "-full")] = { marked, shadow, withIt, without };
    }
  }
  await SidebarController.updateUIState({ ...SidebarController.getUIState(), launcherExpanded: true });
  return out;
})();`;

interface PlateRead {
  scale: number;
  tabs: Record<string, {
    marked: boolean;
    shadow: string;
    withIt: { icon: number[]; mid: number; title: number | null };
    without: { icon: number[]; mid: number; title: number | null };
  }>;
}

/** #159: a light glyph on a dark disc has no plate; a dark one has a plate that moves nothing. */
export async function checkTabIconPlate(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  await withHune(bin, { "hune.theme.mode": "night" }, async ({ m }) => {
    const reads: PlateRead[] = [];
    for (const scale of [1, 1.25, 1.5, 2]) {
      reads.push(await run<PlateRead>(m, PLATE, [scale]));
    }
    d.reads = reads;
    // Evidence for the pull request: night at 100 %, full and icons only,
    // then day (no plate by day).
    await run(
      m,
      `Services.prefs.setStringPref("layout.css.devPixelsPerPx", "1"); return true;`,
    );
    for (
      const [tag, icons, mode] of [
        ["full-night", false, "night"],
        ["icons-night", true, "night"],
        ["full-day", false, "day"],
      ] as const
    ) {
      await run(
        m,
        `return (async () => {
           Services.prefs.setStringPref("hune.theme.mode", arguments[1]);
           await SidebarController.updateUIState({ ...SidebarController.getUIState(), launcherExpanded: !arguments[0] });
           await new Promise((r) => setTimeout(r, 1200));
           return true;
         })();`,
        [icons, mode],
      );
      await shot(m, `tab-icon-plate-${tag}`);
    }
    const bad = (what: string, got: unknown) =>
      f.push(
        finding(
          "tab-icon-plate",
          what,
          JSON.stringify(got),
          "visible bug",
          "hune/chrome/theme/folders.css",
        ),
      );
    for (const r of reads) {
      for (const [key, t] of Object.entries(r.tabs)) {
        const at = `${key} at ${Math.round(r.scale * 100)} %`;
        if (key.startsWith("disc") && t.marked) {
          bad(`${at}: a dark disc with a light glyph is plated`, t);
        }
        if (!key.startsWith("disc") && !t.marked) {
          bad(`${at}: a dark glyph has no plate`, t);
        }
        if (!t.marked) continue;
        if (t.shadow === "none") bad(`${at}: the plate has no spread`, t);
        const moved = t.withIt.icon.some((v, i) =>
          Math.abs(v - t.without.icon[i]) > 0.5
        );
        if (moved) bad(`${at}: the plate moves or resizes the icon`, t);
        if (
          t.withIt.title !== null && t.without.title !== null &&
          Math.abs(t.withIt.title - t.without.title) > 0.5
        ) bad(`${at}: the plate moves the title`, t);
        if (key.endsWith("-icons") && Math.abs(t.withIt.mid) > 1) {
          bad(`${at}: the icon is ${t.withIt.mid} px off the tab's centre`, t);
        }
      }
    }
  });
}

/** E1: no extension pinned by default. */
export async function checkExtensionsUnpinned(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const dir = Deno.makeTempDirSync({ prefix: "hune-qa-ext-" });
  Deno.writeTextFileSync(
    path.join(dir, "manifest.json"),
    JSON.stringify({
      manifest_version: 2,
      name: "Hune QA pinned",
      version: "1.0",
      browser_specific_settings: { gecko: { id: "qa-pinned@hune.test" } },
      browser_action: { default_title: "QA", default_area: "navbar" },
    }),
  );
  try {
    await withHune(bin, {}, async ({ m }) => {
      const area = await run<string | null>(
        m,
        `return (async () => {
           const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
           const { FileUtils } = ChromeUtils.importESModule("resource://gre/modules/FileUtils.sys.mjs");
           await AddonManager.installTemporaryAddon(new FileUtils.File(arguments[0]));
           const { CustomizableUI } = ChromeUtils.importESModule("moz-src:///browser/components/customizableui/CustomizableUI.sys.mjs");
           for (let i = 0; i < 50; i++) {
             const p = CustomizableUI.getPlacementOfWidget("qa-pinned_hune_test-browser-action");
             if (p && p.area !== "nav-bar") return p.area;
             await new Promise((r) => setTimeout(r, 200));
           }
           return CustomizableUI.getPlacementOfWidget("qa-pinned_hune_test-browser-action")?.area ?? null;
         })();`,
        [dir],
      );
      d.area = area;
      if (area !== "unified-extensions-area") {
        f.push(
          finding(
            "extensions-unpinned",
            `an extension that asks for the toolbar is in ${
              area ?? "no area"
            }, not the extensions panel`,
            String(area),
            "visible bug",
            "hune/chrome/modules/HuneAdblock.sys.mjs",
          ),
        );
      }
    });
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
}

interface MarkRead {
  name: string;
  w: number;
  h: number;
  dark: boolean;
  plate: string;
}

/** E3, E4: bookmark icons. */
export async function checkBookmarkIcons(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  await withHune(
    bin,
    {
      "browser.toolbars.bookmarks.visibility": "always",
      "hune.theme.mode": "night",
    },
    async ({ m }) => {
      const marks = await run<MarkRead[]>(
        m,
        `return (async () => {
           const png = (colour) => { const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
             c.width = c.height = 16; const x = c.getContext("2d"); x.fillStyle = colour; x.fillRect(0, 0, 16, 16); return c.toDataURL("image/png"); };
           const add = async (url, title, colour) => {
             await PlacesUtils.bookmarks.insert({ parentGuid: PlacesUtils.bookmarks.toolbarGuid, url, title });
             await PlacesUtils.favicons.setFaviconForPage(Services.io.newURI(url), Services.io.newURI(url + "favicon.png"),
               Services.io.newURI(png(colour)));
           };
           await add("https://dark.hune.test/", "", "#000000");
           await add("https://light.hune.test/", "Light", "#F0F0F0");
           // #159: vercel.com's icon, a black disc with a white triangle.
           {
             const url = "https://disc.hune.test/";
             const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
             c.width = c.height = 16; const x = c.getContext("2d");
             x.fillStyle = "#000"; x.beginPath(); x.arc(8, 8, 8, 0, 7); x.fill();
             x.fillStyle = "#fff"; x.beginPath(); x.moveTo(8, 4.5); x.lineTo(12, 11.5); x.lineTo(4, 11.5); x.fill();
             await PlacesUtils.bookmarks.insert({ parentGuid: PlacesUtils.bookmarks.toolbarGuid, url, title: "Disc" });
             await PlacesUtils.favicons.setFaviconForPage(Services.io.newURI(url), Services.io.newURI(url + "favicon.png"),
               Services.io.newURI(c.toDataURL("image/png")));
           }
           await new Promise((r) => setTimeout(r, 3000));
           return [...document.querySelectorAll("#PersonalToolbar toolbarbutton.bookmark-item")].map((e) => {
             const b = e.getBoundingClientRect(); const icon = e.querySelector(".toolbarbutton-icon");
             return { name: e.getAttribute("label") ?? "", w: b.width, h: b.height, dark: e.hasAttribute("hune-dark-icon"),
               plate: icon ? getComputedStyle(icon).backgroundColor : "" };
           });
         })();`,
      );
      d.marks = marks;
      await shot(m, "bookmark-icons-night");
      await run(
        m,
        `return (async () => {
           Services.prefs.setStringPref("hune.theme.mode", "day");
           await new Promise((r) => setTimeout(r, 1200));
           return true;
         })();`,
      );
      await shot(m, "bookmark-icons-day");
      const bad = (what: string, where: string) =>
        f.push(
          finding(
            "bookmark-icons",
            what,
            JSON.stringify(marks),
            "visible bug",
            where,
          ),
        );
      const clear = (c: string) =>
        /rgba\(0, 0, 0, 0\)|transparent/.test(c) || c === "";
      const nameless = marks.find((x) => x.name === "");
      const named = marks.find((x) => x.name === "Light");
      const disc = marks.find((x) => x.name === "Disc");
      if (disc && (disc.dark || !clear(disc.plate))) {
        bad(
          "at night a dark disc with a light glyph gets a plate (#159)",
          `${THEME}/bookmark-icons.ts`,
        );
      }
      if (!nameless || !named) {
        bad("the two bookmarks did not show", `${THEME}/bookmark-icons.ts`);
        return;
      }
      if (Math.abs(nameless.w - nameless.h) > 1) {
        bad(
          `a nameless bookmark is ${Math.round(nameless.w)} x ${
            Math.round(nameless.h)
          } px, not a square`,
          "hune/chrome/theme/topbar.css",
        );
      }
      if (!nameless.dark || clear(nameless.plate)) {
        bad(
          "at night a black bookmark icon has no light plate",
          `${THEME}/bookmark-icons.ts`,
        );
      }
      if (named.dark || !clear(named.plate)) {
        bad(
          "at night a light bookmark icon gets a plate it does not need",
          "hune/chrome/theme/topbar.css",
        );
      }
    },
  );
}

interface Frame {
  compact: string | null;
  mode: string | null;
  sidebarMode: string | null;
  urlbar: string | null;
  topbar: string | null;
  themed: boolean;
  theme: string | null;
  bg: string;
  toolbox: string;
  sidebar: string;
  iconsOnly: boolean;
  early: boolean;
  sideEnd: boolean;
  focusable: boolean;
}

interface FirstFrame {
  launch: Frame;
  atLoad: Frame | null;
  after: Frame;
}

const FRAME = `
  const r = win.document.documentElement;
  const tabs = win.document.getElementById("tabbrowser-tabs");
  const vis = (id) => win.getComputedStyle(win.document.getElementById(id)).opacity;
  const inp = win.document.getElementById("urlbar-input");
  return { compact: r.getAttribute("hune-compact"), mode: r.getAttribute("hune-compact-mode"),
    sidebarMode: r.getAttribute("hune-compact-sidebar"), urlbar: r.getAttribute("hune-urlbar-position"),
    topbar: r.getAttribute("hune-topbar-mode"), themed: r.hasAttribute("hune-theme"),
    theme: r.getAttribute("hune-theme"), bg: win.getComputedStyle(r).backgroundColor,
    toolbox: vis("navigator-toolbox"), sidebar: vis("sidebar-container"),
    early: r.hasAttribute("hune-early-layout"), sideEnd: r.hasAttribute("sidebar-positionend"),
    focusable: !!inp && (inp.focus(), win.document.activeElement === inp),
    iconsOnly: tabs?.getAttribute("orient") === "vertical" && !tabs.hasAttribute("expanded") };
`;

/**
 * #125: the saved layout is on a window from its first frame, not only once
 * the theme feature has run, and Firefox's default layout is never shown
 * first. A real restart (compact, address in the sidebar, reduced top bar,
 * night, icons only; quit; same profile), then a new window whose root is
 * read as its document loads (before the theme feature) and again once the
 * theme is set.
 */
export async function checkCompactRestore(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  let s = await start(bin, { prefs: QUIET });
  const profile = s.profile;
  try {
    await s.m.setContext("chrome");
    await sleep(3000);
    await run(
      s.m,
      `return (async () => {
         const p = Services.prefs;
         p.setStringPref("hune.theme.mode", "night");
         p.setStringPref("hune.urlbar.position", "sidebar");
         p.setStringPref("hune.topbar.mode", "reduced");
         p.setBoolPref("sidebar.position_start", false);
         p.setStringPref("hune.compact.mode", "left");
         p.setBoolPref("hune.compact.enabled", true);
         const st = SidebarController.getUIState();
         await SidebarController.updateUIState({ ...st, launcherExpanded: false });
         return true;
       })();`,
    );
    await sleep(2000);
  } finally {
    await quit(s);
  }
  s = await start(bin, { profile, prefs: QUIET });
  try {
    await s.m.setContext("chrome");
    await sleep(3000);
    const got = await run<FirstFrame>(
      s.m,
      `return (async () => {
         const read = (win) => { ${FRAME} };
         const launch = read(Services.wm.getMostRecentWindow("navigator:browser"));
         let atLoad = null;
         const obs = { observe(win, topic) {
           if (topic !== "domwindowopened") return;
           win.addEventListener("DOMContentLoaded", () => {
             if (win.document.documentElement.getAttribute("windowtype") !== "navigator:browser") return;
             // After the other DOMContentLoaded listeners (Hune's own).
             win.setTimeout(() => { atLoad = read(win); }, 0);
           }, { once: true });
         } };
         Services.ww.registerNotification(obs);
         const win = OpenBrowserWindow();
         await new Promise((ok) => win.addEventListener("load", ok, { once: true }));
         const until = Date.now() + 15000;
         while (!win.document.documentElement.hasAttribute("hune-theme") && Date.now() < until) {
           await new Promise((ok) => setTimeout(ok, 100));
         }
         await new Promise((ok) => setTimeout(ok, 2000));
         Services.ww.unregisterNotification(obs);
         const after = read(win);
         win.close();
         return { launch, atLoad, after };
       })();`,
    );
    d.firstFrame = got;
    const bad = (what: string) =>
      f.push(
        finding(
          "compact-restore",
          what,
          JSON.stringify(got),
          "visible bug",
          `${THEME}/early.ts`,
        ),
      );
    const at = got.atLoad;
    if (!at) {
      bad("the new window's first load was not seen");
    } else {
      const want: [string, unknown, unknown][] = [
        ["compact", at.compact, "true"],
        ["compact mode", at.mode, "left"],
        ["address position", at.urlbar, "sidebar"],
        ["top bar mode", at.topbar, "reduced"],
      ];
      for (const [name, have, expected] of want) {
        if (have !== expected) {
          bad(
            `the first frame has no saved ${name} (${have}), so the default layout shows first`,
          );
        }
      }
      if (!at.themed && (at.toolbox !== "0" || at.sidebar !== "0")) {
        bad(
          "Firefox's default toolbars and sidebar show in the first frame, before Hune's layout",
        );
      }
      if (!at.early || !at.sideEnd) {
        bad("the first frame has no early layout marker or sidebar side");
      }
      if (!at.focusable) {
        bad(
          "the address field cannot take the focus in the first frame (Ctrl+N)",
        );
      }
      if (!at.themed && at.bg !== "rgb(18, 16, 22)") {
        bad(`the night window's first frame is not the night frame (${at.bg})`);
      }
    }
    if (
      !got.launch.early || got.launch.compact !== "true" || !got.launch.sideEnd
    ) {
      bad("the launch window did not get the early layout");
    }
    const a = got.after;
    if (
      a.compact !== "true" || a.urlbar !== "sidebar" ||
      a.topbar !== "reduced" ||
      a.theme !== "night" || !a.iconsOnly
    ) {
      bad("a saved layout setting is gone once the window has loaded");
    }
  } finally {
    await quit(s);
  }
}
