// SPDX-License-Identifier: MPL-2.0
//
// RC14 (Thomas's hand test of the RC13 installer, U1 to U6): the pure
// helpers of the drop on open folders and of hune/qa-rc14.ts, and the
// stylesheet promises that need no running window. The behaviour is proved
// on CI by hune/qa-rc14.ts.
//
//   deno test -A --unstable-sloppy-imports hune/rc14_test.ts

import { assert, assertEquals } from "@std/assert";
import * as path from "@std/path";
import {
  addNotches,
  fullStep,
  learnNotch,
  MIN_FULL,
  normalFull,
  NOTCH_PX,
  PAN_THRESHOLD,
  panOffset,
  pastPanThreshold,
  wheelFactor,
  wheelNotches,
} from "./chrome/actors/HuneZoomMath.sys.mjs";
import { indicatorLabel } from "../browser-features/chrome/common/hune-zoom/types.ts";
import {
  dragShift,
  folderDropAt,
} from "../browser-features/chrome/common/hune-tabs/drop.ts";
import {
  bandFaults14,
  ctrlTabFaults,
  type Frame,
  glowPoints,
  iconsPeekFaults,
  type PeekRead,
  plateFaults,
  pushFaults,
  redRuns,
  revealFaults,
  ringLines,
  ruleRows,
  settledAt,
} from "./qa-rc14.ts";

const ROOT = path.resolve(
  path.dirname(path.fromFileUrl(import.meta.url)),
  "..",
);
const read = (p: string) => Deno.readTextFileSync(path.join(ROOT, p));

// ------------------------------------------------------------ U5

Deno.test("U5: a drop anywhere on an open folder's plate goes into it", () => {
  // The folder's row 100-134, three tabs of 34 px under it, no gap.
  const folder = {
    header: { top: 100, bottom: 134 },
    tabs: [
      { top: 134, bottom: 168 },
      { top: 168, bottom: 202 },
      { top: 202, bottom: 236 },
    ],
  };
  // The row's top quarter: Firefox drops before the folder there.
  assertEquals(folderDropAt(108, [folder]), {
    folder: 0,
    tab: 0,
    before: true,
  });
  assertEquals(folderDropAt(150, [folder]), {
    folder: 0,
    tab: 0,
    before: true,
  });
  assertEquals(folderDropAt(160, [folder]), {
    folder: 0,
    tab: 0,
    before: false,
  });
  // The lower part of the last tab: Firefox drops after the folder there.
  assertEquals(folderDropAt(233, [folder]), {
    folder: 0,
    tab: 2,
    before: false,
  });
  // Off the plate.
  assertEquals(folderDropAt(96, [folder]), null);
  assertEquals(folderDropAt(240, [folder]), null);
  // A gap between two tabs goes before the tab under it.
  const gapped = {
    header: folder.header,
    tabs: [{ top: 136, bottom: 168 }, { top: 172, bottom: 204 }],
  };
  assertEquals(folderDropAt(170, [gapped]), {
    folder: 0,
    tab: 1,
    before: true,
  });
  assertEquals(folderDropAt(135, [gapped]), {
    folder: 0,
    tab: 0,
    before: true,
  });
  // The second of two folders; a folder with no tab left is no target.
  const second = {
    header: { top: 300, bottom: 334 },
    tabs: [{ top: 334, bottom: 368 }],
  };
  assertEquals(folderDropAt(350, [folder, second]), {
    folder: 1,
    tab: 0,
    before: true,
  });
  assertEquals(
    folderDropAt(110, [{ header: folder.header, tabs: [] }]),
    null,
  );
});

Deno.test("U5: the drag's shift is taken back to find the rows", () => {
  assertEquals(dragShift("translateY(-34px)"), -34);
  assertEquals(dragShift("translateY(12.5px)"), 12.5);
  assertEquals(dragShift(""), 0);
  assertEquals(dragShift("translateX(20px)"), 0);
});

Deno.test("U5: the drop is wired after Firefox's, on the tab strip", () => {
  const index = read("browser-features/chrome/common/hune-tabs/index.ts");
  assert(index.includes("const stopFolderDrop = folderDropTarget(strip);"));
  assert(index.includes("stopFolderDrop();"));
  const drop = read("browser-features/chrome/common/hune-tabs/drop.ts");
  assert(drop.includes('strip.addEventListener("dragover", onDragOver);'));
  assert(drop.includes("data.dropElement = rows[at.folder][at.tab];"));
  // A folded folder is no target: only the open ones are read.
  assert(drop.includes("!group.collapsed"));
});

// ------------------------------------------------------------ U1

const frame = (t: number, w: number, o: number | null, ink: number | null) =>
  ({
    t,
    w,
    l: 0,
    expanded: true,
    inView: o !== null,
    o,
    ink,
    motion: null,
  }) as Frame;

Deno.test("U1: the sidebar settles when its box stops moving", () => {
  assertEquals(
    settledAt([
      frame(0, 48, null, null),
      frame(16, 90, null, null),
      frame(
        240,
        240,
        1,
        0.2,
      ),
      frame(400, 240, 1, 0.2),
    ]),
    240,
  );
});

Deno.test("U1: words hidden after the sidebar settles are a fault", () => {
  // RC13: hidden for the slide, faded in after it (400 ms and more).
  const rc13 = [
    frame(0, 48, null, null),
    frame(120, 150, 0, 0),
    frame(250, 240, 0, 0),
    frame(300, 240, 0, 0),
    frame(420, 240, 0.6, 0.1),
    frame(520, 240, 1, 0.2),
  ];
  assertEquals(revealFaults(rc13, 0.2, true).length, 1);
  // RC14: drawn all along, the edge uncovering them.
  const rc14 = [
    frame(0, 48, null, null),
    frame(120, 150, 1, 0.19),
    frame(250, 240, 1, 0.2),
    frame(420, 240, 1, 0.2),
  ];
  assertEquals(revealFaults(rc14, 0.2, true), []);
  // A peek fades in on purpose: judged from 150 ms after it settles.
  const peek = [
    frame(0, 240, 0.2, 0.05),
    frame(240, 240, 1, 0.2),
    frame(400, 240, 1, 0.2),
  ];
  assertEquals(revealFaults(peek, 0.2, false), []);
  assertEquals(
    revealFaults([...peek, frame(500, 240, 0.5, 0.1)], 0.2, false).length,
    1,
  );
  assert(revealFaults(rc14, 0, true)[0].includes("no ink"));
});

Deno.test("U1: the words are not hidden while the width slides", () => {
  const css = read("hune/chrome/theme/compact.css");
  assert(
    !/\[hune-icons-motion\] #sidebar-container :is\(\.tab-label-container[^{]*\{\s*opacity: 0/
      .test(css),
    "no rule hides the words during the slide",
  );
  assert(
    css.includes(
      "min-width: calc(var(--hune-icons-full) - var(--hune-curtain-margin, 0px)) !important;",
    ),
  );
  const ts = read("browser-features/chrome/common/hune-theme/icons-motion.ts");
  assert(ts.includes('root.style.setProperty("--hune-icons-full"'));
  assert(ts.includes('root.style.removeProperty("--hune-icons-full")'));
});

// ------------------------------------------------------------ U2 and U3

const sand = [241, 228, 209];
const tint = [214, 222, 200];

Deno.test("U2: one plate, rounded, nothing past it", () => {
  const good = {
    bg: sand,
    plate: tint,
    side: [tint, tint, tint, tint],
    end: [tint, tint],
    outside: [sand, sand],
    corners: [sand, sand],
    under: sand,
  };
  assertEquals(plateFaults(good), []);
  // RC13: the tint on the folder's row only.
  assertEquals(
    plateFaults({ ...good, side: [tint, tint, sand, sand] }).length,
    1,
  );
  assertEquals(plateFaults({ ...good, plate: sand }).length, 1);
  assertEquals(plateFaults({ ...good, corners: [tint, sand] }).length, 1);
  assertEquals(plateFaults({ ...good, outside: [tint, sand] }).length, 1);
  assertEquals(plateFaults({ ...good, under: tint }).length, 1);
  const box = (l: number, t: number, r: number, b: number) => ({ l, t, r, b });
  const boxes = {
    head: box(8, 100, 240, 134),
    tile: box(8, 100, 240, 134),
    tabs: [
      {
        ...box(8, 134, 240, 168),
        pill: box(20, 135, 240, 167),
        selected: false,
      },
      {
        ...box(8, 168, 240, 202),
        pill: box(20, 169, 240, 201),
        selected: true,
      },
    ],
    loose: { ...box(8, 202, 240, 236), pill: box(8, 203, 240, 235) },
    above: box(8, 66, 240, 100),
    radius: 8,
    sidebar: box(0, 0, 248, 900),
    rtl: false,
  };
  assertEquals(plateFaults(good, boxes), []);
  // RC13: the step was a margin, the tab's box 12 px in.
  const stepped = {
    ...boxes,
    tabs: boxes.tabs.map((t) => ({ ...t, l: 20 })),
  };
  assertEquals(plateFaults(good, stepped).length, 2);
});

Deno.test("U2: the plate is drawn under the row and every tab", () => {
  const css = read("hune/chrome/theme/folders.css");
  assert(
    /\[expanded\] tab-group\[hune-folder\] > \.tabbrowser-tab \{\s*margin-inline-start: 0 !important;\s*padding-inline-start: var\(--hune-folder-step\) !important;\s*background-image: linear-gradient\(var\(--hune-folder-plate\), var\(--hune-folder-plate\)\) !important;/
      .test(css),
  );
  assert(
    css.includes(
      ".tabbrowser-tab:nth-last-child(1 of .tabbrowser-tab:not([hidden]))",
    ),
  );
});

const band = [226, 225, 205];

Deno.test("U3: one band under the tile, as wide, rounded at its end", () => {
  const good = {
    bg: sand,
    band,
    gaps: [band, band, band],
    edges: [band, band, [250, 247, 240]],
    outside: [sand, [236, 225, 210]],
    // The end column runs by the page card's shadow: judged against the
    // same column beside the row above.
    outsideRef: [sand, [236, 225, 210]],
    foot: [band, band],
    corners: [sand, sand],
    tile: [200, 215, 190],
    foldedTile: [201, 215, 190],
  };
  assertEquals(bandFaults14(good), []);
  // RC13: the band started square under the tile's rounded foot.
  assertEquals(bandFaults14({ ...good, foot: [sand, sand] }).length, 1);
  assertEquals(bandFaults14({ ...good, band: sand }).length, 1);
  assertEquals(bandFaults14({ ...good, gaps: [band, sand, band] }).length, 1);
  assertEquals(bandFaults14({ ...good, edges: [band, sand] }).length, 1);
  assertEquals(bandFaults14({ ...good, outside: [band, sand] }).length, 1);
  assertEquals(bandFaults14({ ...good, corners: [band, sand] }).length, 1);
  // RC13: a 20 % tile over the 11 % band read darker than folded.
  assertEquals(
    bandFaults14({ ...good, tile: [185, 205, 178] }).length,
    1,
  );
});

// ------------------------------------------------------------ U4

Deno.test("U4: the top bar pushing the page has no look of its own", () => {
  const good = {
    win: 1440,
    toolbox: { l: 0, t: 0, r: 1440, b: 48 },
    card: { l: 8, t: 52, r: 1432, b: 892 },
    dpr: 1,
    bar: {
      shadow: "none",
      radius: [0, 0, 0, 0],
      bg: "rgba(0, 0, 0, 0)",
      after: "none",
      opacity: 1,
    },
    cardRadius: 16,
    inset: 4,
  };
  assertEquals(pushFaults(good, -4), []);
  // RC13: a card of its own, inset, with inverse corners, over the page.
  const rc13 = {
    ...good,
    toolbox: { l: 4, t: 4, r: 1436, b: 52 },
    card: { l: 8, t: 8, r: 1432, b: 892 },
    bar: {
      shadow: "rgba(0, 0, 0, 0.1) 0px 0px 0px 1px",
      radius: [16, 16, 0, 0],
      bg: "rgb(40, 36, 44)",
      after: "radial-gradient(...), radial-gradient(...)",
      opacity: 1,
    },
  };
  assertEquals(pushFaults(rc13, 44).length, 7);
  const css = read("hune/chrome/theme/compact.css");
  assert(
    css.includes(
      ':root[hune-theme][hune-compact="true"]:not([hune-compact-mode="left"], [hune-compact-sidebar="float"]):is([hune-topbar-peek], :not([hune-launcher]):has(#navigator-toolbox:focus-within)) {',
    ),
  );
  // The RC11 card look stays, for the floating mode only.
  const card = [
    ...css.matchAll(
      /^:root[^{]*#navigator-toolbox(?::focus-within)?(?:::after)? \{[^}]*(?:radial-gradient|var\(--hune-peek-bg\) !important)/gm,
    ),
  ];
  assertEquals(card.length, 2);
  for (const m of card) {
    assert(m[0].includes('[hune-compact-sidebar="float"]'), m[0]);
  }
});

// ------------------------------------------------------------ icons peek

const layout = (over: Partial<PeekRead> = {}): PeekRead => ({
  win: { w: 1280, h: 800 },
  dpr: 1,
  sidebar: { l: 0, t: 44, r: 48, b: 800 },
  card: { l: 48, t: 48, r: 1272, b: 792 },
  tab: { l: 8, t: 60, r: 40, b: 92 },
  shown: 1,
  expanded: false,
  ...over,
});

Deno.test("icons peek: the glow is read in the icons-only column's gutters", () => {
  const left = glowPoints(layout());
  assertEquals(left.length, 12);
  assertEquals(left.map(([x]) => x).filter((x, i, a) => a.indexOf(x) === i), [
    1,
    4,
    43,
  ]);
  assertEquals(left.map(([, y]) => y).slice(0, 4), [798, 788, 740, 600]);
  // On the window's right (or right to left), mirrored.
  const right = glowPoints(
    layout({ sidebar: { l: 1232, t: 44, r: 1280, b: 800 } }),
  );
  assertEquals(right[0], [1278, 798]);
  assertEquals(right.at(-1), [1236, 600]);
});

Deno.test("icons peek: the pushing column is the icons-only sidebar", () => {
  const normal = layout();
  const px = glowPoints(normal).map(() => [64, 40, 33]);
  const peek = layout({
    sidebar: { l: 0, t: 8, r: 48, b: 800 },
    card: { l: 48, t: 8, r: 1272, b: 792 },
  });
  assertEquals(iconsPeekFaults(normal, peek, px, px), []);
  assertEquals(
    iconsPeekFaults(normal, peek, px, px.map(([r, g, b]) => [r + 3, g + 2, b])),
    [],
    "a glow a little taller is the same glow",
  );
  // RC14 as Thomas saw it: half a gap in, a gap before the card, a gap
  // above the foot, the frame bare around the glow.
  const rc14 = layout({
    sidebar: { l: 4, t: 8, r: 52, b: 792 },
    card: { l: 60, t: 8, r: 1272, b: 792 },
    tab: { l: 12, t: 24, r: 44, b: 56 },
  });
  const bare = px.map((p, i) => i < 4 ? [32, 24, 28] : p);
  const faults = iconsPeekFaults(normal, rc14, px, bare);
  assertEquals(faults.length, 5, faults.join("\n"));
  assert(faults.some((x) => x.includes("from the window's edge")));
  assert(faults.some((x) => x.includes("page card starts 60")));
  assert(faults.some((x) => x.includes("8 px above the window's foot")));
  assert(faults.some((x) => x.includes("glow")));
  // A wider column (the 248 px fallback before any measure) is a fault.
  assert(
    iconsPeekFaults(
      normal,
      layout({ sidebar: { l: 0, t: 8, r: 248, b: 800 } }),
      px,
      px,
    ).some((x) => x.includes("248 px wide")),
  );
  // On the right: the edges are read from the window's right.
  const rightNormal = layout({
    sidebar: { l: 1232, t: 44, r: 1280, b: 800 },
    card: { l: 8, t: 48, r: 1232, b: 792 },
    tab: { l: 1240, t: 60, r: 1272, b: 92 },
  });
  assertEquals(
    iconsPeekFaults(
      rightNormal,
      { ...rightNormal, sidebar: { l: 1232, t: 8, r: 1280, b: 800 } },
      px,
      px,
    ),
    [],
  );
});

Deno.test("icons peek: compact mode gives the icons-only column its layout box", () => {
  const css = read("hune/chrome/theme/compact.css");
  const push =
    ':root[hune-theme][hune-compact="true"]:not([hune-compact-mode="top"], [hune-compact-sidebar="float"])';
  const icons = ':has(#tabbrowser-tabs[orient="vertical"]:not([expanded]))';
  const rule = (sel: string) => {
    const at = css.indexOf(sel + " {");
    assert(at >= 0, sel);
    return css.slice(at, css.indexOf("}", at));
  };
  const box = rule(`${push}${icons} #sidebar-container`);
  assert(box.includes("inset-inline: 0 auto !important;"), "against the edge");
  assert(box.includes("bottom: 0 !important;"), "down to the foot");
  assert(
    rule(`${push}${icons} #sidebar-container > sidebar-main`).includes(
      "padding-inline: var(--s-2) !important;",
    ),
    "the pills 8 px from each side",
  );
  assert(
    rule(`${push}[hune-sidebar-peek]${icons} #tabbrowser-tabbox`).includes(
      "margin-inline-start: calc(var(--h-md) + 2 * var(--s-2)) !important;",
    ),
    "the card right after the icons-only width",
  );
  // The same width as sidebar.css's icons only.
  assert(
    read("hune/chrome/theme/sidebar.css").includes(
      "width: calc(var(--h-md) + 2 * var(--s-2)) !important;",
    ),
  );
});

// ------------------------------------------------------------ Ctrl+Tab

Deno.test("Ctrl+Tab: one ring is one line, a shadow none", () => {
  const page = [200, 200, 200], panel = [250, 246, 240], ring = [180, 170, 160];
  const run = (p: number[], n: number) => Array.from({ length: n }, () => p);
  assertEquals(ringLines([...run(page, 8), ring, ...run(panel, 8)]), [8]);
  // A ring, then a second one in another colour: two lines.
  assertEquals(
    ringLines([
      ...run(page, 6),
      ring,
      ...run(panel, 3),
      [120, 140, 230],
      ...run(panel, 6),
    ])
      .length,
    2,
  );
  // A 2 px border is one line; a soft shadow fading into the page is none.
  assertEquals(
    ringLines([...run(page, 6), ring, ring, ...run(panel, 6)]).length,
    1,
  );
  const shadow = Array.from(
    { length: 12 },
    (_, i) => [200 - i * 4, 200 - i * 4, 200 - i * 4],
  );
  assertEquals(ringLines([...shadow, ...run([150, 150, 150], 6)]), []);
});

Deno.test("Ctrl+Tab: one red ring per side, no line around the selected tile", () => {
  const run = (p: number[], n: number) => Array.from({ length: n }, () => p);
  const page = [200, 200, 200], panel = [250, 246, 240], red = [255, 0, 0];
  const fill = [236, 230, 222], dusk = [224, 118, 58];
  assertEquals(redRuns([...run(page, 10), red, ...run(panel, 13)]), 1);
  assertEquals(
    redRuns([...run(page, 9), red, page, red, ...run(panel, 13)]),
    2,
    "a doubled ring",
  );
  const side = [...run(page, 10), red, ...run(panel, 13)];
  const redScans = {
    panelStart: side,
    panelEnd: side,
    panelTop: side,
    panelBottom: side,
  };
  const clean = {
    tileStart: [...run(panel, 6), ...run(fill, 8)],
    tileEnd: [...run(panel, 6), ...run(fill, 8)],
    tileTop: [...run(panel, 6), ...run(fill, 6)],
  };
  const now = {
    contentBox: { l: 4, t: 4, r: 934, b: 158 },
    tile: { l: 169, t: 14, r: 314, b: 146 },
    preview: { text: "none" },
    label: { text: "none" },
  };
  assertEquals(ctrlTabFaults(now, clean, redScans), []);
  // As Thomas saw it: a 2 px dusk border on the tile, pulled up against the
  // panel's ring, and Firefox's halo around the words.
  const rc14 = {
    contentBox: now.contentBox,
    tile: { l: 169, t: 5, r: 314, b: 137 },
    preview: {
      text: "rgb(31, 31, 31) 0px 0px 1px, rgb(31, 31, 31) 0px 0px 2px",
    },
    label: { text: "none" },
  };
  const bordered = [...run(panel, 6), dusk, dusk, ...run(fill, 6)];
  const faults = ctrlTabFaults(rc14, {
    tileStart: bordered,
    tileEnd: bordered,
    tileTop: bordered,
  }, redScans);
  assertEquals(faults.length, 5, faults.join("\n"));
  assert(faults.some((x) => x.includes("1 px under the panel's edge")));
  assert(faults.some((x) => x.includes("halo")));
  assert(
    ctrlTabFaults(now, clean, { ...redScans, panelTop: run(panel, 24) })[0]
      .includes("0 ring line(s) on the panel's top side"),
  );
});

Deno.test("Ctrl+Tab: the selected tile is a fill, clear of the panel's ring", () => {
  const css = read("hune/chrome/theme/misc.css").replaceAll("\r\n", "\n");
  const rule = (sel: string) => {
    const at = css.indexOf(sel);
    assert(at >= 0, sel);
    return css.slice(at, css.indexOf("}", at));
  };
  assert(
    rule(
      ":root[hune-theme] .ctrlTab-preview[selected] > .ctrlTab-preview-inner,\n:root[hune-theme] #ctrlTab-showAll:focus {",
    ).includes("border-color: transparent !important;"),
    "no line around the selected tile",
  );
  assert(
    rule(":root[hune-theme] .ctrlTab-preview-inner {").includes(
      "margin-top: 0 !important;",
    ),
    "not pulled up against the panel's ring",
  );
  assert(
    rule(":root[hune-theme] :is(.ctrlTab-preview, #ctrlTab-showAll) {")
      .includes("text-shadow: none !important;"),
    "no halo around the words",
  );
  assert(!css.includes("border-color: var(--hune-dusk) !important;"));
});

// ------------------------------------------------------------ U6

Deno.test("U6: a rule in the panel's pixels is found, words are not", () => {
  const w = 40, h = 12;
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([30, 27, 33, 255], i * 4);
  // A rule on row 3; "words" on row 8 (every other pixel lit).
  for (let x = 0; x < w; x++) data.set([60, 56, 64, 255], (3 * w + x) * 4);
  for (let x = 0; x < w; x += 2) {
    data.set([230, 225, 220, 255], (8 * w + x) * 4);
  }
  const img = { width: w, height: h, data };
  assertEquals(ruleRows(img, { l: 0, r: w, top: 0, bottom: h }, [30, 27, 33]), [
    3,
  ]);
  assertEquals(
    ruleRows(img, { l: 0, r: w, top: 4, bottom: h }, [30, 27, 33]),
    [],
  );
});

Deno.test("U6: Firefox's separator under its hidden header goes too", () => {
  const css = read("hune/chrome/theme/menus.css");
  assert(
    css.includes(
      ":root[hune-theme] #hune-appmenu-historyView > :is(.panel-header, toolbarseparator) {",
    ),
  );
  assert(css.includes("padding-top: var(--panel-subview-body-padding-block);"));
});

Deno.test("zoom below 100 % (RC15): tenths both ways, from 30 %, never past 100 % going in", () => {
  // Down a notch at a time: exactly 0.9, 0.8 ... 0.3, then no lower.
  const down: number[] = [];
  let z = 1;
  for (let i = 0; i < 8; i++) down.push(z = fullStep(z, 1));
  assertEquals(down, [0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.3]);
  assertEquals(MIN_FULL, 0.3);
  // And back up: exactly 0.4 ... 1, never past 100 %.
  const up: number[] = [];
  for (let i = 0; i < 8; i++) up.push(z = fullStep(z, -1));
  assertEquals(up, [0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1]);
  // Merged notches: each a tenth; in, capped at 100 %.
  assertEquals(fullStep(1, 3), 0.7);
  assertEquals(fullStep(0.5, -9), 1);
  assertEquals(fullStep(0.4, 20), 0.3);
  // A level read back rounded is its tenth: one step from it is the next.
  assertEquals(fullStep(0.9988, 1), 0.9);
  assertEquals(fullStep(0.9057, 1), 0.8);
  assertEquals(fullStep(0.8947, -1), 1);
  // Between tenths (Firefox's 67 %, a site at 133 %): to the next tenth.
  assertEquals(fullStep(0.67, 1), 0.6);
  assertEquals(fullStep(0.67, -1), 0.7);
  assertEquals(fullStep(1.33, 1), 1.3);
  assertEquals(fullStep(1.1, 1), 1);
  assertEquals(fullStep(1.1, -1), 1.1, "never in from above 100 %");
  assertEquals(fullStep(0.8, 0), 0.8);
  assertEquals(fullStep(Number.NaN, 1), 0.9);
});

Deno.test("zoom levels read back are normalised to their tenth (RC15)", () => {
  assertEquals(normalFull(0.9988), 1, "Gecko's 1 at some scales");
  assertEquals(normalFull(1.0012), 1);
  assertEquals(normalFull(0.904), 0.9, "a glide's frame the browser kept");
  assertEquals(normalFull(0.899), 0.9);
  assertEquals(normalFull(0.3), 0.3);
  assertEquals(normalFull(0.67), 0.67, "Firefox's 67 % stays");
  assertEquals(normalFull(1.33), 1.33);
  assertEquals(normalFull(1.25), 1.25);
  assertEquals(normalFull(0), 1);
  assertEquals(normalFull(Number.NaN), 1);
  // The tenths are the very numbers 0.9, 0.7 ... (no 0.30000000000000004).
  for (const t of [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]) {
    assertEquals(normalFull(t + 0.004), t);
    assertEquals(normalFull(t - 0.004), t);
  }
  // The pill says the step: 0.899 is 90 %, not 89 %; 0.9988 shows nothing.
  assertEquals(indicatorLabel(1, 0.899), "90 %");
  assertEquals(indicatorLabel(1, 0.8947), "90 %");
  assertEquals(indicatorLabel(1, 0.9988), null);
  assertEquals(indicatorLabel(1.0003, 0.9), "90 %");
  assertEquals(indicatorLabel(1.25, 1), "125 %");
  assertEquals(indicatorLabel(1, 0.67), "67 %");
});

Deno.test("a touchpad's small deltas add up to whole tenths; a notch is one", () => {
  // Lines: a notch of 3 lines is one; merged notches count each.
  assertEquals(wheelNotches(3, 1, 3), 1);
  assertEquals(wheelNotches(-9, 1, 3), -3);
  assertEquals(wheelNotches(1, 2), 1, "a page is one");
  assertEquals(wheelNotches(NOTCH_PX, 0), 1);
  // 7 x 8 px: the 7th makes one step, 0.12 left; 13 x 8 px make two.
  let sum = 0;
  const made: number[] = [];
  for (let i = 0; i < 13; i++) {
    const r = addNotches(sum, wheelNotches(8, 0));
    sum = r.sum;
    made.push(r.steps);
  }
  assertEquals(made.indexOf(1), 6);
  assertEquals(made.reduce((a, b) => a + b, 0), 2);
  // Turning the other way starts afresh: no step from the old remainder.
  const turn = addNotches(0.9, wheelNotches(-8, 0));
  assertEquals(turn.steps, 0);
  assert(turn.sum < 0);
  assertEquals(addNotches(0, -1).steps, -1);
  assertEquals(addNotches(0.999999999999, 0).steps, 0);
  assertEquals(addNotches(0.5, 0.5).steps, 1, "exactly one notch");
});

Deno.test("a notch's lines are learnt from whole notches only", () => {
  // A high-resolution wheel's quarter notch (0.75 line) taught 0.75: every
  // later 3-line notch then counted four times.
  assertEquals(learnNotch(Infinity, 0.75, 1), Infinity);
  assertEquals(learnNotch(Infinity, 3, 1), 3);
  assertEquals(learnNotch(3, -1, 1), 1);
  assertEquals(learnNotch(3, 1.5, 1), 3);
  assertEquals(learnNotch(3, 40, 0), 3, "pixels teach nothing");
  // And a fraction of a notch zooms by its fraction, not a whole quarter.
  const quarter = wheelFactor(-0.75, 1, 3);
  assert(quarter > 1.05 && quarter < 1.06, `a quarter notch: ${quarter}`);
  assertEquals(wheelFactor(-3, 1, 3), 1.25);
});

Deno.test("pan: a press under the threshold is a click; the page follows the hand within its range", () => {
  assertEquals(PAN_THRESHOLD, 4);
  assert(!pastPanThreshold(0, 0));
  assert(!pastPanThreshold(2, 3), "3.6 px is still a click");
  assert(pastPanThreshold(3, 3), "4.2 px pans");
  assert(pastPanThreshold(-4, 0), "any direction");
  // At 2x, 100 screen px move the visual viewport 50 CSS px back.
  assertEquals(panOffset(300, 100, 2, 0, 1000), 250);
  assertEquals(panOffset(300, -100, 2, 0, 1000), 350);
  // Clamped at both ends; a page narrower than its view stays at min.
  assertEquals(panOffset(10, 100, 2, 0, 1000), 0);
  assertEquals(panOffset(990, -100, 2, 0, 1000), 1000);
  assertEquals(panOffset(0, -100, 2, 0, -5), 0);
  // Right to left: the range lies below 0.
  assertEquals(panOffset(-300, 100, 2, -800, 0), -350);
  assertEquals(panOffset(-790, 100, 2, -800, 0), -800);
});

Deno.test("rc13-zoom QA: the RC13 run's stepped levels fail it, Hune's zoom passes", async () => {
  const { panFaults, zoomReadFaults } = await import("./qa-rc13pages.ts");
  // What CI read on RC13/RC14 (run 48528291782): Firefox's 90 % step.
  assert(
    zoomReadFaults({ zoom: 0.9, scale: 1, pill: "90 %" }, {
      zoom: 0.8,
      scale: 1,
    }).length,
  );
  // RC15: the page left at 0.9988 by a glide's last frame fails, as does a
  // pill that says 89 % for 90 %.
  assert(
    zoomReadFaults({ zoom: 1, bc: 0.9988, scale: 1, pill: "" }, {
      zoom: 1,
      scale: 1,
    }).length,
  );
  assert(
    zoomReadFaults({ zoom: 0.9, scale: 1, pill: "89 %" }, {
      zoom: 0.9,
      scale: 1,
    }).length,
  );
  assertEquals(
    zoomReadFaults({ zoom: 0.9, bc: 0.9, scale: 1, pill: "90 %" }, {
      zoom: 0.9,
      scale: 1,
    }),
    [],
  );
  assertEquals(
    zoomReadFaults({ zoom: 0.8, scale: 1, pill: "80 %" }, {
      zoom: 0.8,
      scale: 1,
    }),
    [],
  );
  assertEquals(
    zoomReadFaults({ zoom: 1, scale: 1.5625, pill: "156 %" }, {
      zoom: 1,
      scale: 1.5625,
    }),
    [],
  );
  assert(
    zoomReadFaults({ zoom: 1, scale: 1, pill: "100 %" }, { zoom: 1, scale: 1 })
      .length,
    "no pill at 100 %",
  );
  const ok = {
    scale: 1.5625,
    start: { left: 100, top: 100 },
    dragged: { left: 176.8, top: 151.2 },
    released: { left: 176.8, top: 151.2 },
    clicked: { left: 176.8, top: 151.2 },
    clicksBefore: 0,
    clicksAfterDrag: 0,
    clicksAfterClick: 1,
  };
  assertEquals(panFaults(ok, -120, -80), []);
  assert(
    panFaults(
      { ...ok, dragged: ok.start, released: ok.start, clicked: ok.start },
      -120,
      -80,
    ).length,
    "no pan",
  );
  assert(
    panFaults({ ...ok, clicksAfterDrag: 1, clicksAfterClick: 2 }, -120, -80)
      .length,
    "the drag clicked",
  );
  assert(
    panFaults({ ...ok, clicked: { left: 190, top: 151.2 } }, -120, -80).length,
    "a click panned",
  );
});

Deno.test("merged wheel notches each count, whatever the lines of one notch", async () => {
  const { wheelFactor, wheelScale } = await import(
    "./chrome/actors/HuneZoomMath.sys.mjs"
  );
  // Gecko merged three 3-line notches into one 9-line event (CI, RC14 review).
  assertEquals(fullStep(0.4, wheelNotches(-9, 1, 3)), 0.7);
  assertEquals(fullStep(0.5, wheelNotches(-12, 1, 3)), 0.9);
  assertEquals(fullStep(0.6, wheelNotches(-15, 1, 3)), 1, "stops at 100 %");
  assertEquals(wheelScale(1, -6, 1), 1.5625);
  // One notch of 1 line or of 5 lines is one notch.
  assertEquals(wheelFactor(-1, 1, 1), 1.25);
  assertEquals(wheelFactor(5, 1, 5), 0.8);
  assertEquals(wheelFactor(-10, 1, 5), 1.5625);
  // Pages: one per event.
  assertEquals(wheelFactor(-1, 2), 1.25);
});
