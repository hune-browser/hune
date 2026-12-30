// SPDX-License-Identifier: MPL-2.0
//
// Unit tests of RC18 (Thomas's hand test of RC17): the QA's own reads
// (hune/qa-rc18.ts) and the fixes' pure parts.
//
//   deno test -A hune/rc18_test.ts

import { assert, assertEquals } from "@std/assert";
import {
  rampFaults,
  sitePanelFaults,
  starFolded,
  starShown,
  zoomFreeFaults,
} from "./qa-rc18.ts";

Deno.test("rc18-zoom-free: a free zoom above 100 %, never stepped", () => {
  const ok = { zoom: 1, scale: 1.95, stepped: false, pill: "195 %" };
  assertEquals(zoomFreeFaults(ok, { zoom: 1, minScale: 1.8 }), []);
  // Stuck at 100 % (RC17 with a touchpad's small steps).
  const stuck = { zoom: 1, scale: 1, stepped: false, pill: "" };
  assert(zoomFreeFaults(stuck, { zoom: 1, minScale: 1.3 }).length > 0);
  // Firefox's steps instead of the visual zoom.
  const stepped = { zoom: 1.1, scale: 1, stepped: true, pill: "110 %" };
  const faults = zoomFreeFaults(stepped, { zoom: 1, minScale: 1, maxScale: 1 });
  assert(faults.some((x) => /stepped/.test(x)));
  assert(faults.some((x) => /window zoom 1.1/.test(x)));
  // Over a saved 110 %: the pill is the product.
  assertEquals(
    zoomFreeFaults(
      { zoom: 1.1, scale: 1.5625, stepped: false, pill: "172 %" },
      { zoom: 1.1, minScale: 1.5 },
    ),
    [],
  );
});

Deno.test("rc18-fades: a ramp passes, a pop, a jump of room and a slow fade fail", () => {
  const frames = (vals: number[], widths?: number[]) =>
    vals.map((v, i) => [i * 16, v, widths?.[i] ?? 28]);
  const ramp = [0, 0, 0.2, 0.45, 0.65, 0.8, 0.9, 0.96, 1, 1, 1];
  assertEquals(rampFaults(frames(ramp), 1), []);
  assertEquals(rampFaults(frames([...ramp].reverse()), -1), []);
  // At once.
  assert(
    rampFaults(frames([0, 0, 1, 1, 1, 1]), 1).some((x) => /pops in/.test(x)),
  );
  assert(
    rampFaults(frames([1, 1, 0, 0, 0, 0]), -1).some((x) => /vanishes/.test(x)),
  );
  // The opacity fades, but its room opens at once.
  const widths = [0, 0, 28, 28, 28, 28, 28, 28, 28, 28, 28];
  assert(
    rampFaults(frames(ramp, widths), 1, true).some((x) =>
      /opens at once/.test(x)
    ),
  );
  const growing = [0, 0, 6, 13, 19, 23, 26, 27, 28, 28, 28];
  assertEquals(rampFaults(frames(ramp, growing), 1, true), []);
  // Back and forth.
  assert(
    rampFaults(frames([0, 0, 0.3, 0.6, 0.2, 0.7, 0.9, 1, 1]), 1).some((x) =>
      /goes back/.test(x)
    ),
  );
});

Deno.test("rc18-star-panel: shown and folded", () => {
  const base = {
    star: { x: 0, y: 0, w: 28, h: 28 },
    opacity: 1,
    visibility: "visible",
    starred: false,
    panel: "open",
    trust: "closed",
    anchored: true,
    hovered: false,
    name: "",
    panelBox: null,
  };
  assert(starShown(base));
  assert(!starFolded(base));
  assert(starFolded({ ...base, star: { x: 0, y: 0, w: 0, h: 28 } }));
  assert(starFolded({ ...base, visibility: "hidden" }));
  assert(!starShown({ ...base, opacity: 0.4 }));
});

Deno.test("rc18-site-panel: one line, one column, one card, never cut", () => {
  const good = {
    state: "open",
    texts: { host: 64, connection: 64, "card title": 64, trackers: 65 },
    icons: { "site icon": 38, "shield plate": 38, count: 39 },
    boxes: [{ id: "trustpanel-graphic-section", bg: "rgb(29, 34, 27)" }],
    sizes: ["15px", "13px", "12px", "22px"],
    clipped: [],
    connCut: { cut: false, w: 300, text: "Connexion sécurisée" },
    hostTop: 12,
    connTop: 52,
  };
  assertEquals(sitePanelFaults(good), []);
  const rc17 = {
    ...good,
    texts: { host: 40, connection: 230, "card title": 92, trackers: 40 },
    boxes: [...good.boxes, {
      id: "trustpanel-toggle-section",
      bg: "rgb(26, 23, 32)",
    }],
    connCut: { cut: true, w: 150, text: "Connexion sécurisée" },
    connTop: 14,
  };
  const faults = sitePanelFaults(rc17);
  for (
    const want of [
      /connection is cut/,
      /beside the site's name/,
      /off the line/,
      /tinted boxes/,
    ]
  ) assert(faults.some((x) => want.test(x)), String(want));
  assert(
    sitePanelFaults({ ...good, sizes: ["15px", "14px", "13px", "12px"] }).some((
      x,
    ) => /sizes of type/.test(x)),
  );
});

Deno.test("zoom: a touchpad's or a fine wheel's small steps leave 100 %", async () => {
  const { learnPixelNotch, wheelNotches, wheelScale } = await import(
    "./chrome/actors/HuneZoomMath.sys.mjs"
  );
  // 4 and 9 px touchpad steps, 0.25 and 0.1 line fine-wheel steps.
  for (const [dy, mode] of [[-4, 0], [-9, 0], [-0.25, 1], [-0.1, 1]]) {
    let s = 1;
    for (let i = 0; i < 40; i++) s = wheelScale(s, dy, mode, 3, 100);
    assert(s > 1.3, `${dy} ${mode}: ${s}`);
  }
  // Out near 100 %: still snaps back.
  assertEquals(wheelScale(1.05, 30), 1);
  assertEquals(wheelScale(1.01, 4), 1);
  // A 100 or 120 px notch is one notch once learnt; merged ones count.
  assertEquals(learnPixelNotch(Infinity, -120, 0), 120);
  assertEquals(learnPixelNotch(120, -100, 0), 100);
  assertEquals(
    learnPixelNotch(100, -8, 0),
    100,
    "touchpad steps teach nothing",
  );
  assertEquals(learnPixelNotch(100, -3, 1), 100, "lines teach nothing here");
  assertEquals(wheelScale(1, -100, 0, 3, 100), 1.25);
  assertEquals(wheelScale(1, -200, 0, 3, 100), 1.5625);
  assertEquals(wheelNotches(120, 0, 3, 120), 1);
  assertEquals(wheelNotches(120, 0, 3, 100), 1.2);
});

Deno.test("zoom: a hold check never turns a free page into Firefox's steps mid-gesture", () => {
  const src = Deno.readTextFileSync(
    new URL("./chrome/actors/HuneZoomChild.sys.mjs", import.meta.url),
  );
  assert(/stopHold\(\) \{/.test(src));
  // Every wheel, reset, Escape and closed tab drops the pending check.
  assert((src.match(/this\.stopHold\(\);/g) ?? []).length >= 4);
  assert(/if \(this\.glide\) return;/.test(src));
  assert(/if \(scale > MIN_SCALE \+ 0\.01\) return;/.test(src));
});

Deno.test("bookmarks: Firefox's default set stays behind, Zen's too; the user's come in", async () => {
  const {
    geckoBookmarkTree,
    isFirefoxDefaultBookmark,
    mozillaDefaultsToRemove,
  } = await import("./chrome/modules/HuneImportCore.mjs");
  const { ZEN_DEFAULTS, ZEN_USER } = await import("./qa-rc18.ts");
  const t = 1_700_000_000_000_000;
  const folder = { id: 10, type: 2, title: "Mozilla Firefox", guid: "f" };
  for (const [title, url] of ZEN_DEFAULTS) {
    // Zen touched it (lastModified later): still Firefox's.
    const node = { type: 1, url, title, added: t, modified: t + 9 };
    assert(isFirefoxDefaultBookmark(node, folder, [node]), title);
  }
  // A renamed one in the folder, modified since: the user's.
  assert(
    !isFirefoxDefaultBookmark(
      {
        type: 1,
        url: ZEN_DEFAULTS[0][1],
        title: "My Firefox help",
        added: t,
        modified: t + 9,
      },
      folder,
    ),
  );
  // A language whose titles are not listed, never modified: Firefox's.
  assert(
    isFirefoxDefaultBookmark(
      {
        type: 1,
        url: "https://www.mozilla.org/he/about/",
        title: "עלינו",
        added: t,
        modified: t,
      },
      folder,
    ),
  );
  // The same page in a folder of the user's with other pages: theirs.
  const work = { id: 11, type: 2, title: "Work", guid: "w" };
  const help = {
    type: 1,
    url: ZEN_DEFAULTS[0][1],
    title: ZEN_DEFAULTS[0][0],
    added: t,
    modified: t,
  };
  const other = { type: 1, url: "https://a.example/", title: "A" };
  assert(!isFirefoxDefaultBookmark(help, work, [help, other]));
  // On the toolbar: only Getting Started is Firefox's there.
  const toolbar = { id: 3, type: 2, guid: "toolbar_____" };
  assert(
    isFirefoxDefaultBookmark(
      {
        type: 1,
        url: "https://www.mozilla.org/fr/firefox/central/",
        title: "Getting Started",
        added: t,
        modified: t + 1,
      },
      toolbar,
    ),
  );
  assert(
    !isFirefoxDefaultBookmark(
      {
        type: 1,
        url: "https://www.mozilla.org/about/",
        title: "About Us",
        added: t,
        modified: t,
      },
      toolbar,
    ),
  );
  // A whole Zen profile: the folder goes, the user's three come in.
  const rows = [
    { id: 1, type: 2, parent: 0, guid: "root________" },
    { id: 2, type: 2, parent: 1, guid: "menu________" },
    { id: 3, type: 2, parent: 1, guid: "toolbar_____" },
    {
      id: 500,
      type: 2,
      parent: 2,
      title: "Mozilla Firefox",
      guid: "zf",
      added: t,
      modified: t + 9,
    },
    {
      id: 501,
      type: 2,
      parent: 2,
      title: "Work",
      guid: "zw",
      added: t,
      modified: t + 9,
    },
    ...ZEN_DEFAULTS.map(([title, url], i) => ({
      id: 600 + i,
      type: 1,
      parent: 500,
      title,
      url,
      added: t,
      modified: i % 2 ? t + 9 : t,
    })),
    {
      id: 650,
      type: 1,
      parent: 3,
      title: "Getting Started",
      url: "https://www.mozilla.org/fr/firefox/central/",
      added: t,
      modified: t + 9,
    },
    ...ZEN_USER.map(([title, url, where], i) => ({
      id: 700 + i,
      type: 1,
      title,
      url,
      added: t,
      modified: t + 9,
      parent: where === "toolbar" ? 3 : title === "Firefox notes" ? 501 : 500,
    })),
  ];
  const { count } = geckoBookmarkTree(rows, new Set(), {
    bookmark: 1,
    folder: 2,
  });
  assertEquals(count, ZEN_USER.length);

  // The one-off cleanup: only a folder proven to be Firefox's set.
  const held = [
    { guid: "f1", type: 2, parent: "menu", title: "Mozilla Firefox" },
    {
      guid: "a",
      type: 1,
      parent: "f1",
      title: "Get Help",
      url: "https://support.mozilla.org/products/firefox",
      visits: 0,
    },
    {
      guid: "b",
      type: 1,
      parent: "f1",
      title: "About Us",
      url: "https://www.mozilla.org/about/",
      visits: 0,
    },
    { guid: "f2", type: 2, parent: "menu", title: "Mozilla Firefox" },
    {
      guid: "c",
      type: 1,
      parent: "f2",
      title: "Obtenir de l’aide",
      url: "https://support.mozilla.org/fr/products/firefox",
      visits: 0,
    },
    {
      guid: "d",
      type: 1,
      parent: "f2",
      title: "Mine",
      url: "https://qa.example/mine",
      visits: 0,
    },
    { guid: "f3", type: 2, parent: "menu", title: "Mozilla Firefox" },
    {
      guid: "e",
      type: 1,
      parent: "f3",
      title: "About Us",
      url: "https://www.mozilla.org/about/",
      visits: 2,
    },
    { guid: "f4", type: 2, parent: "menu", title: "Mozilla Firefox" },
    {
      guid: "g",
      type: 1,
      parent: "f4",
      title: "My help",
      url: "https://www.mozilla.org/about/",
      visits: 0,
    },
    {
      guid: "h",
      type: 1,
      parent: "menu",
      title: "About Us",
      url: "https://www.mozilla.org/about/",
      visits: 0,
    },
  ];
  assertEquals(mozillaDefaultsToRemove(held), {
    bookmarks: ["a", "b"],
    folders: ["f1"],
  });
});

Deno.test("site panel: the trackers as a number", async () => {
  const { trackerCount } = await import(
    "../browser-features/chrome/common/hune-site/types.ts"
  );
  assertEquals(trackerCount('{"count":2}'), 2);
  assertEquals(trackerCount('{"count":0}'), 0);
  assertEquals(trackerCount(null), 0);
  assertEquals(trackerCount("not json"), 0);
  const { tr, trCount } = await import(
    "../browser-features/chrome/common/hune-theme/locale.ts"
  );
  assertEquals(
    trCount(2, "tracker blocked", "trackers blocked", "fr"),
    "traqueurs bloqués",
  );
  assertEquals(
    trCount(1, "tracker blocked", "trackers blocked", "fr"),
    "traqueur bloqué",
  );
  assertEquals(
    trCount(5, "tracker blocked", "trackers blocked", "ru"),
    "трекеров заблокировано",
  );
  assertEquals(tr("trackers blocked", "en"), "trackers blocked");
});

Deno.test("address field: the icons fold instead of vanishing, and stay for their panel", () => {
  const css = Deno.readTextFileSync(
    new URL("./chrome/theme/topbar.css", import.meta.url),
  );
  // #108: the star went into the site tools panel; the field's reload
  // still folds.
  assert(/#urlbar #star-button-box \{\s*display: none !important;/.test(css));
  assert(/#urlbar:not\(:hover, \[focused\], \[hune-anchored\]\)/.test(css));
  assert(/width: 0 !important;/.test(css));
  const copy = Deno.readTextFileSync(
    new URL(
      "../browser-features/chrome/common/hune-copy/index.ts",
      import.meta.url,
    ),
  );
  assert(/"hune-anchored"/.test(copy));
  assert(/popupshowing/.test(copy) && /popuphidden/.test(copy));
});
