// SPDX-License-Identifier: MPL-2.0
//
// The tab notices (#154, chrome/theme/notices.css): Firefox's notification
// toolbar under the top bar became a bar across the whole window that pushed
// the page down. Now a card over the top of the page card. The browser side
// is the QA check `notices` (hune/qa-notices.ts).
//
//   deno test -A hune/notices_test.ts

import { assert, assertEquals, assertFalse } from "@std/assert";

const read = (f: string) =>
  Deno.readTextFileSync(new URL(f, import.meta.url)).replace(/\r\n/g, "\n");
const CSS = read("./chrome/theme/notices.css");
const CODE = CSS.replace(/\/\*[\s\S]*?\*\//g, "");

Deno.test("#154 the notices are cards over the page: the toolbar keeps no height", () => {
  assert(
    CODE.includes(":root[hune-theme] #notifications-toolbar {"),
    "the real parent of the notices in this build",
  );
  assert(/#notifications-toolbar \{[^}]*height: 0 !important;/.test(CODE));
  assert(
    /#tab-notification-deck > \.notificationbox-stack \{[^}]*position: absolute;/
      .test(CODE),
  );
  assert(CODE.includes("var(--hune-url-left"), "centred on the page card");
  assert(CODE.includes("var(--hune-url-width"), "centred on the page card");
  assert(/#navigator-toolbox \{\s*z-index: 6;/.test(CODE), "above the page");
});

Deno.test("#154 the card follows the panel tokens, day and night", () => {
  assertEquals(CODE.match(/#[0-9a-fA-F]{3,8}\b/g), null, "no raw colour");
  assertFalse(/rgba?\(/.test(CODE), "no raw colour");
  for (
    const token of [
      "--hune-panel",
      "--hune-text",
      "--hune-card-shadow",
      "--hune-card-ring",
      "--hune-r-tile",
      "--hune-accent",
      "--hune-on-accent",
    ]
  ) assert(CODE.includes(`var(${token})`), token);
  assert(
    /notification-message::before \{\s*display: none !important;/.test(CODE),
    "Firefox's gradient stripe",
  );
});

Deno.test("#154 it is loaded, and the in-page box rule of frame.css stays", () => {
  assert(
    read("./chrome/theme/hune.css").includes('@import url("notices.css");'),
  );
  assert(
    read("./chrome/theme/frame.css").includes(
      ".browserContainer > .notificationbox-stack {",
    ),
  );
});

Deno.test("#154 the QA thresholds: a good pair passes, a bar and a moved card fail", async () => {
  const { noticeCardFaults } = await import("./qa-notices.ts");
  const card = (y: number, over: Record<string, unknown> = {}) => ({
    x: 500,
    y,
    w: 500,
    h: 40,
    radius: "16px",
    background: "rgb(255, 250, 243)",
    shadow: "rgba(80, 50, 20, 0.18) 0px 18px 48px 0px",
    ...over,
  });
  const page = [259, 48, 1173, 844];
  const good = { panel: "rgb(255, 250, 243)", cards: [card(60), card(108)] };
  assertEquals(noticeCardFaults(good, page), []);
  const bar = {
    panel: good.panel,
    cards: [
      card(48, {
        x: 4,
        w: 1432,
        radius: "4px",
        background: "rgb(255, 255, 255)",
      }),
      card(92, {
        x: 4,
        w: 1432,
        radius: "4px",
        background: "rgb(255, 255, 255)",
      }),
    ],
  };
  assertEquals(noticeCardFaults(bar, page).length, 10);
  assertEquals(
    noticeCardFaults({ ...good, toolbar: 40 }, page),
    ["the notification toolbar keeps 40 px of height"],
  );
  assertEquals(
    noticeCardFaults({ ...good, toolbar: null }, page),
    ["no #notifications-toolbar in the window: notices.css styles nothing"],
  );
  // Just inside and just outside the tolerances: 3 px off the 8 px gap, 8 px
  // off the 12 px top pass; 4 and 9 px do not.
  assertEquals(
    noticeCardFaults(
      { ...good, cards: [card(60 + 8), card(108 + 8 + 3)] },
      page,
    ),
    [],
  );
  assertEquals(
    noticeCardFaults({ ...good, cards: [card(60), card(108 + 4)] }, page)
      .length,
    1,
  );
  assertEquals(
    noticeCardFaults({ ...good, cards: [card(60 + 9), card(108 + 9)] }, page)
      .length,
    1,
  );
  const off = { panel: good.panel, cards: [card(60), card(130)] };
  assert(noticeCardFaults(off, page).some((f) => f.includes("between")));
});
