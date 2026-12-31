// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: Thomas's RC16 hand test (RC17), the sidebar's
// breathing room ("a hair more space between the things").
//   rc17-spacing   the full sidebar with three pinned sites, six loose tabs,
//                  an open folder of two tabs and a folded folder, night and
//                  day: two loose pills stand --hune-row-space (6 px) apart,
//                  a folder's plate as far from the pill next to it, "New
//                  tab" 6 px from the pinned sites and 10 px from the next
//                  pill when there is none (RC16: 5 and 7); every pill stays 32 px, and inside the open
//                  folder's plate the rows keep RC16's 2 px (one piece).
//                  Icons only keeps its 40 px pitch (8 px between pills).
//                  Each pass leaves a window shot and a zoomed shot of the
//                  sidebar.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import { decodeBase64 } from "@std/encoding/base64";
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

/** The gap between two loose rows of the full sidebar (tokens.css). */
export const ROW_SPACE = 6;
/** Inside a folder's plate: RC16's rhythm, unchanged. */
export const PLATE_ROW_SPACE = 2;
/**
 * "New tab" to the first pill under it with no pinned site: its 6 px margin
 * (5 in RC16), the empty pinned box's 1 px and the row's half gap, 3 px (1
 * in RC16, 2 in RC17): RC16 read 7 on CI, RC17 9.
 */
export const NEWTAB_SPACE = 10;
/** "New tab" to the pinned sites' box (5 px in RC16). */
export const NEWTAB_PINNED = 6;
/** Icons only: one row is a 32 px pill and 8 px. */
export const IO_SPACE = 8;
export const PILL = 32;

type M = Session["m"];

async function run<T>(m: M, script: string, args: unknown[] = []): Promise<T> {
  return await m.executeScript(script, args) as T;
}

/** A zoomed (x2) picture of the sidebar's column. */
const CROP = `
  const box = document.getElementById("sidebar-container").getBoundingClientRect();
  const x = Math.max(0, box.left), w = Math.min(box.width, 360), top = Math.max(0, box.top), h = box.height;
  const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
  c.width = Math.ceil(w * 2);
  c.height = Math.ceil(h * 2);
  const k = c.getContext("2d");
  k.scale(2, 2);
  k.drawWindow(window, x, top, w, h, "rgb(255,0,255)");
  return c.toDataURL("image/png");`;

async function shot(m: M, name: string): Promise<void> {
  try {
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await Deno.writeFile(
      path.join(OUT, "shots", `rc17spacing-${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
    const url = await run<string>(m, CROP);
    await Deno.writeFile(
      path.join(OUT, "shots", `rc17spacing-${name}-sidebar.png`),
      decodeBase64(url.slice(url.indexOf(",") + 1)),
    );
  } catch { /* a shot is evidence, not the check */ }
}

/**
 * The scene: three pinned sites, then loose 1-3, an open folder of two
 * tabs, loose 4, a folded folder of two tabs, loose 5-6; loose 2 selected.
 */
const SCENE = `
  return (async () => {
    const wait = (t) => new Promise((r) => setTimeout(r, t));
    for (const g of gBrowser.getAllTabGroups()) g.ungroupTabs();
    await wait(300);
    const keep = gBrowser.addTrustedTab("about:blank");
    gBrowser.selectedTab = keep;
    gBrowser.removeTabs(gBrowser.tabs.filter((t) => t !== keep));
    await wait(500);
    const add = (t) => gBrowser.addTrustedTab("data:text/html,<title>" + t + "</title>" + t);
    const pins = ["Mail", "Calendar", "Music"].map(add);
    for (const p of pins) gBrowser.pinTab(p);
    const loose = [];
    loose.push(add("Loose one"), add("Loose two"), add("Loose three"));
    const open = [add("Open folder, first"), add("Open folder, second")];
    loose.push(add("Loose four"));
    const folded = [add("Folded folder, first"), add("Folded folder, second")];
    loose.push(add("Loose five"), add("Loose six"));
    gBrowser.selectedTab = loose[1];
    gBrowser.removeTab(keep);
    await wait(1200);
    const g1 = gBrowser.addTabGroup(open, { label: "Reading", insertBefore: open[0] });
    const g2 = gBrowser.addTabGroup(folded, { label: "Later", insertBefore: folded[0] });
    Services.prefs.setStringPref("hune.tabs.folders", JSON.stringify({
      [g1.id]: { color: "#2f8f5b", icon: "star" },
      [g2.id]: { color: "#c0603a", icon: "folder" },
    }));
    g1.collapsed = false;
    g2.collapsed = true;
    gBrowser.selectedTab = loose[1];
    await wait(1500);
    window.__rc17 = { loose, g1, g2 };
    return "";
  })();`;

/** The rows of the list, top to bottom, as the eye reads them. */
const READ = `
  const { loose, g1, g2 } = window.__rc17;
  const r = (el) => { const b = el.getBoundingClientRect(); return { t: b.top, b: b.bottom, h: b.height }; };
  const pill = (t) => r(t.querySelector(".tab-background"));
  const head = (g) => r(g.querySelector(":scope > .tab-group-label-container"));
  const shown = (g) => [...g.querySelectorAll(":scope > .tabbrowser-tab")].filter((t) => t.getBoundingClientRect().height > 0);
  const nt = document.getElementById("vertical-tabs-newtab-button");
  const pinned = document.getElementById("pinned-tabs-container");
  const plate = (g) => {
    const h = head(g), tabs = shown(g);
    return { t: h.t, b: tabs.length ? r(tabs[tabs.length - 1]).b : h.b, head: h, tabs: tabs.map((t) => ({ box: r(t), pill: pill(t) })) };
  };
  return {
    expanded: document.getElementById("tabbrowser-tabs").hasAttribute("expanded"),
    newtab: r(nt),
    pinned: pinned ? r(pinned) : null,
    loose: loose.map(pill),
    open: plate(g1),
    folded: plate(g2),
  };`;

const LAYOUT = `
  return (async () => {
    document.getElementById("hune-layout-compact-" + arguments[0])?.doCommand();
    await new Promise((r) => setTimeout(r, 1500));
    return document.getElementById("tabbrowser-tabs").hasAttribute("expanded");
  })();`;

interface Box {
  t: number;
  b: number;
  h: number;
}

interface Plate {
  t: number;
  b: number;
  head: Box;
  tabs: { box: Box; pill: Box }[];
}

export interface SpacingRead {
  expanded: boolean;
  newtab: Box;
  pinned: Box | null;
  loose: Box[];
  open: Plate;
  folded: Plate;
}

const near = (a: number, b: number) => Math.abs(a - b) <= 0.5;
const px = (n: number) => Math.round(n * 10) / 10;

/** What is wrong with the full sidebar's spacing (RC17). */
export function spacingFaults(x: SpacingRead): string[] {
  const out: string[] = [];
  const [l1, l2, l3, l4, l5, l6] = x.loose;
  for (const [i, p] of x.loose.entries()) {
    if (!near(p.h, PILL)) {
      out.push(`loose ${i + 1}'s pill is ${px(p.h)} px tall, not ${PILL}`);
    }
  }
  const gaps: [string, number, number][] = [
    ["loose 1 to loose 2", l2.t - l1.b, ROW_SPACE],
    ["loose 2 to loose 3", l3.t - l2.b, ROW_SPACE],
    ["loose 3 to the open folder's plate", x.open.t - l3.b, ROW_SPACE],
    ["the open folder's plate to loose 4", l4.t - x.open.b, ROW_SPACE],
    ["loose 4 to the folded folder's plate", x.folded.t - l4.b, ROW_SPACE],
    ["the folded folder's plate to loose 5", l5.t - x.folded.b, ROW_SPACE],
    ["loose 5 to loose 6", l6.t - l5.b, ROW_SPACE],
  ];
  // Inside the open plate: the row is 32 px and 2 px of plate, each tab
  // its 32 px pill and 1 px above and below (RC16).
  const o = x.open;
  if (o.tabs.length !== 2) {
    out.push(`the open folder shows ${o.tabs.length} tabs, not 2`);
  } else {
    gaps.push(
      [
        "the open folder's row to its first pill",
        o.tabs[0].pill.t - (o.head.t + PILL),
        PLATE_ROW_SPACE + 1,
      ],
      [
        "the open folder's two pills",
        o.tabs[1].pill.t - o.tabs[0].pill.b,
        PLATE_ROW_SPACE,
      ],
      [
        "the open folder's last pill to the plate's foot",
        o.b - o.tabs[1].pill.b,
        PLATE_ROW_SPACE / 2,
      ],
    );
    for (const [i, t] of o.tabs.entries()) {
      if (!near(t.pill.h, PILL)) {
        out.push(
          `the open folder's tab ${i + 1} pill is ${px(t.pill.h)} px tall`,
        );
      }
    }
  }
  if (x.folded.tabs.length) out.push("the folded folder shows a tab");
  if (x.pinned && !near(x.pinned.t - x.newtab.b, NEWTAB_PINNED)) {
    out.push(
      `"New tab" to the pinned sites: ${
        px(x.pinned.t - x.newtab.b)
      } px, not ${NEWTAB_PINNED}`,
    );
  }
  if (!near(x.folded.head.h, PILL + PLATE_ROW_SPACE)) {
    out.push(
      `the folded folder's row is ${px(x.folded.head.h)} px tall, not ${
        PILL + PLATE_ROW_SPACE
      }`,
    );
  }
  for (const [what, got, want] of gaps) {
    if (!near(got, want)) out.push(`${what}: ${px(got)} px apart, not ${want}`);
  }
  return out;
}

/** What is wrong with the icons-only column's pitch (unchanged by RC17). */
export function iconsFaults(x: SpacingRead): string[] {
  const out: string[] = [];
  const [l1, l2, l3] = x.loose;
  for (
    const [what, got] of [["loose 1 to loose 2", l2.t - l1.b], [
      "loose 2 to loose 3",
      l3.t - l2.b,
    ]] as const
  ) {
    if (!near(got, IO_SPACE)) {
      out.push(`icons only, ${what}: ${px(got)} px apart, not ${IO_SPACE}`);
    }
  }
  return out;
}

/** RC17: the full sidebar's rows a hair further apart, icons only as it was. */
export async function checkRc17Spacing(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "rc17-spacing",
        what,
        JSON.stringify(got).slice(0, 4000),
        "visible bug",
        "hune/chrome/theme/sidebar.css",
      ),
    );
  for (const pass of ["night", "day"]) {
    const s = await start(bin, {
      prefs: { ...QUIET, "hune.theme.mode": pass },
    });
    try {
      const m = s.m;
      await m.setContext("chrome");
      await sleep(3000);
      const made = await run<string>(m, SCENE);
      if (made) {
        bad(`${pass}: the scene could not be made (${made})`, made);
        continue;
      }
      // Move the pointer off the sidebar: no hover on a row.
      await m.send("WebDriver:PerformActions", {
        actions: [{
          type: "pointer",
          id: "mouse",
          parameters: { pointerType: "mouse" },
          actions: [{
            type: "pointerMove",
            x: 900,
            y: 400,
            origin: "viewport",
          }],
        }],
      });
      await m.send("WebDriver:ReleaseActions", {});
      await sleep(500);
      const full = await run<SpacingRead>(m, READ);
      await shot(m, pass);
      const faults = full.expanded
        ? spacingFaults(full)
        : ["the sidebar is not the full one"];
      d[pass] = { full, faults };
      if (faults.length) bad(`${pass}: ${faults.join("; ")}`, full);

      // "New tab" to the first pill with no pinned site.
      const unpinned = await run<{ gap: number } | null>(
        m,
        `return (async () => {
           for (const t of gBrowser.tabs.filter((t) => t.pinned)) gBrowser.unpinTab(t);
           await new Promise((r) => setTimeout(r, 900));
           const nt = document.getElementById("vertical-tabs-newtab-button").getBoundingClientRect();
           const rows = [...document.querySelectorAll("#tabbrowser-tabs .tabbrowser-tab:not([hidden]) .tab-background, #tabbrowser-tabs .tab-group-label-container")]
             .map((e) => e.getBoundingClientRect()).filter((r) => r.height > 0 && r.top >= nt.bottom - 1)
             .sort((a, b) => a.top - b.top);
           return rows.length ? { gap: rows[0].top - nt.bottom } : null;
         })();`,
      );
      d[`${pass}, New tab`] = unpinned;
      if (!unpinned || !near(unpinned.gap, NEWTAB_SPACE)) {
        bad(
          `${pass}: "New tab" to the first pill is not ${NEWTAB_SPACE} px`,
          unpinned,
        );
      }

      if (pass === "night") {
        const expanded = await run<boolean>(m, LAYOUT, ["icons"]);
        const icons = await run<SpacingRead>(m, READ);
        await shot(m, `${pass}-icons`);
        const io = expanded ? ["icons only did not open"] : iconsFaults(icons);
        d[`${pass}, icons only`] = { icons, faults: io };
        if (io.length) bad(`${pass}: ${io.join("; ")}`, icons);
        await run(m, LAYOUT, ["off"]);
      }
    } finally {
      await quit(s);
    }
  }
}
