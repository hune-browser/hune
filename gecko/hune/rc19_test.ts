// SPDX-License-Identifier: MPL-2.0
//
// Unit tests of RC19 (Thomas's hand test of RC18): the QA's own reads
// (hune/qa-rc19.ts) and the fixes' pure parts (hune/exe-icons.ts).
//
//   deno test -A hune/rc19_test.ts

import { assert, assertEquals } from "@std/assert";
import {
  foldedFolderFaults,
  type FolderFoldRead,
  panelSizeFaults,
  privateMarkFaults,
} from "./qa-rc19.ts";
import { groupIconDir, parseIco, sameImages } from "./exe-icons.ts";

const read = (p: string) => Deno.readTextFileSync(new URL(p, import.meta.url));

// ------------------------------------------------------------ folder fold

const BG = [30, 28, 26];
const folded = (over: Partial<FolderFoldRead> = {}): FolderFoldRead => ({
  collapsed: true,
  iconsOnly: true,
  head: { l: 4, t: 100, r: 44, b: 140 },
  column: { l: 4, r: 44 },
  total: 2,
  shownInside: [1],
  selIndex: 1,
  sel: { l: 8, t: 140, r: 40, b: 180 },
  after: { l: 8, t: 180, r: 40, b: 220 },
  counter: null,
  bg: BG,
  marks: [],
  ...over,
});

Deno.test("rc19-folder-fold: only the selected tab, nothing under it", () => {
  assertEquals(foldedFolderFaults(folded(), 0), []);
  // RC18 (shot 83): Firefox's "+1" row with its line under the tab.
  const rc18 = foldedFolderFaults(
    folded({
      counter: {
        box: { l: 4, t: 180, r: 60, b: 200 },
        label: { l: 30, t: 182, r: 60, b: 198 },
        text: "+1",
        cut: true,
        tip: "1 onglet supplémentaire",
      },
      after: { l: 8, t: 200, r: 40, b: 240 },
      marks: [[90, 90, 200], [90, 90, 200], [90, 90, 200], BG],
    }),
    0,
  );
  assert(rc18.some((x) => /row stands under the selected tab/.test(x)));
  assert(rc18.some((x) => /cut or out of the folder's column/.test(x)));
  assert(rc18.some((x) => /20 px before the next tab/.test(x)));
  assert(rc18.some((x) => /pixels drawn/.test(x)));
  // A wrong count, a tab that did not go, the selected one gone.
  assert(
    foldedFolderFaults(
      folded({
        counter: {
          box: folded().sel!,
          label: folded().sel!,
          text: "+2",
          cut: false,
          tip: "",
        },
      }),
      40,
    ).some((x) => /"\+2" shown for 1 hidden/.test(x)),
  );
  assert(
    foldedFolderFaults(folded({ shownInside: [0, 1] }), 0).some((x) =>
      /other tab/.test(x)
    ),
  );
  assert(
    foldedFolderFaults(folded({ sel: null, shownInside: [] }), 40).some((x) =>
      /selected tab of the folder is not shown/.test(x)
    ),
  );
  assertEquals(foldedFolderFaults(folded({ collapsed: false }), 0), [
    "the folder did not fold",
  ]);
});

Deno.test("rc19-folder-fold: icons only hides Firefox's counter too", () => {
  const css = read("./chrome/theme/folders.css");
  assert(
    /#tabbrowser-tabs\[orient="vertical"\] tab-group\[hune-folder\] > \.tab-group-overflow-count-container \{\s*display: none !important;/
      .test(css),
  );
});

// ------------------------------------------------------------ site panel

Deno.test("rc19-site-panel: rows, back button, pill and card stay small", () => {
  const ok = {
    state: "open",
    w: 344,
    rows: [
      {
        id: "trustpanel-popup-connection",
        back: false,
        w: 328,
        h: 36,
        font: 13,
      },
      { id: "hune-forget-site", back: false, w: 328, h: 36, font: 13 },
      { id: "subviewbutton-back", back: true, w: 32, h: 32, font: 13 },
    ],
    toggle: { w: 32, h: 16 },
    seeAll: { w: 80, h: 24, font: 12 },
    cardPad: [12, 12],
  };
  assertEquals(panelSizeFaults(ok), []);
  // RC18 (shots 84, 85).
  const rc18 = panelSizeFaults({
    ...ok,
    w: 400,
    rows: [
      { id: "hune-forget-site", back: false, w: 384, h: 44, font: 13 },
      { id: "subviewbutton-back", back: true, w: 48, h: 44, font: 13 },
    ],
    seeAll: { w: 96, h: 28, font: 12 },
    cardPad: [16, 16],
  });
  assert(rc18.some((x) => /400 px wide/.test(x)));
  assert(rc18.some((x) => /hune-forget-site is 44 px tall/.test(x)));
  assert(rc18.some((x) => /back button is 48 x 44/.test(x)));
  assert(rc18.some((x) => /"Show all" is 28 px tall/.test(x)));
  assert(rc18.some((x) => /16 px inside/.test(x)));
  assertEquals(panelSizeFaults({ state: "closed" }), ["the panel is closed"]);
});

Deno.test("rc19-site-panel: the sizes in topbar.css", () => {
  const css = read("./chrome/theme/topbar.css");
  assert(/--hune-site-row: 36px;/.test(css));
  assert(/--controlcenter-popup-content-width: 344px;/.test(css));
  assert(
    /\.panel-header > \.subviewbutton-back:not\(#trustpanel-popup-connection\) \{[^}]*\bwidth: 32px;[^}]*\bheight: 32px;/
      .test(css),
  );
  assert(
    /#trustpanel-popup \.subviewbutton:not\(#trustpanel-popup-connection\) \{\s*min-height: var\(--hune-site-row\);/
      .test(css),
  );
});

// ------------------------------------------------------------ private icon

Deno.test("rc19-private-icon: Hune's mark, never the runtime's mask", () => {
  const ok = {
    mode: "temporary",
    marks: [{
      id: "private-browsing-indicator-icon",
      image: 'url("chrome://hune/content/private-mark.svg")',
      w: 16,
      h: 16,
    }],
  };
  assertEquals(privateMarkFaults(ok), []);
  assert(
    privateMarkFaults({
      ...ok,
      marks: [{
        ...ok.marks[0],
        image:
          'url("chrome://browser/skin/privatebrowsing/private-browsing.svg")',
      }],
    }).length > 0,
  );
  assertEquals(privateMarkFaults({ ...ok, marks: [] }), [
    "no private mark is shown",
  ]);
  assert(privateMarkFaults({ ...ok, mode: null }).length > 0);
});

Deno.test("rc19-private-icon: the .ico and its icon group", () => {
  const bytes = Deno.readFileSync(
    new URL("./branding/icons/private/private.ico", import.meta.url),
  );
  const ico = parseIco(bytes);
  assertEquals(ico.map((i) => i.w), [16, 24, 32, 48, 64, 128, 256]);
  assert(sameImages(ico.map((i, k) => ({ ...i, id: k + 1 })), ico));
  assert(!sameImages(ico.slice(1), ico));
  const dir = groupIconDir(ico, [32, 33, 34, 35, 36, 37, 38]);
  const v = new DataView(dir.buffer);
  assertEquals(v.getUint16(2, true), 1);
  assertEquals(v.getUint16(4, true), 7);
  assertEquals(dir.length, 6 + 7 * 14);
  // The 256 px image is written as 0, its id after its size.
  assertEquals(dir[6 + 6 * 14], 0);
  assertEquals(v.getUint32(6 + 6 * 14 + 8, true), ico[6].data.length);
  assertEquals(v.getUint16(6 + 6 * 14 + 12, true), 38);
  const pkg = read("./package.ts");
  assert(
    /replaceIconGroup\(\s*path\.join\(binDir, "hune\.exe"\),\s*PRIVATE_ICON_GROUP/
      .test(pkg),
  );
});
