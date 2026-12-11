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
