// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts for the RC10 spaces items (docs/prd-rc10.md, B):
//   spaces-rc10     B1 the space card sets a gradient of three colours and
//                   an angle, read back on the space and on the window, and
//                   the glow switches off on its own; B3 with a blue space
//                   whose gradient ends in sand, the selected "New tab" row
//                   is blue, not orange; B4 switching space slides the tab
//                   list from the side of the space it goes to; B2 closing
//                   every tab of a space keeps that space, with a new tab.
//   private-spaces  B5 a private window (asked by day) is night and shows no
//                   space control: space bar, space button, "Move to another
//                   space", the main menu's day / night row; the same
//                   controls are counted in a normal window to prove the
//                   count sees them. Its pill shows Hune's private mark.
// Headless, one browser each.

import type { MarionetteClient } from "../tools/src/browser_connector.ts";
import {
  type Finding,
  finding,
  quit,
  type Session,
  type Severity,
  sleep,
  start,
} from "./qa-core.ts";

const PREFS = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "hune.theme.mode": "day",
  "intl.locale.requested": "en-US",
};

async function chrome<T>(
  m: MarionetteClient,
  script: string,
  args: unknown[] = [],
): Promise<T> {
  await m.setContext("chrome");
  return await m.executeScript(script, args) as T;
}

/** Red, green, blue of a CSS colour as the window paints it over white. */
const RGB = `
  const rgbOf = (colour) => {
    const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas").getContext("2d");
    c.fillStyle = "#FFFFFF"; c.fillRect(0, 0, 1, 1);
    c.fillStyle = colour; c.fillRect(0, 0, 1, 1);
    return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
`;

export interface Shift {
  t: number;
  x: number;
}

/**
 * RC11 (D2): a slide the eye sees: at least 4 frames where the tab list is
 * 4 px or more off its place, one of them 100 ms or more after the click.
 */
export function slideVisible(shifts: Shift[] | undefined): boolean {
  const off = (shifts ?? []).filter((s) => Math.abs(s.x) >= 4);
  return off.length >= 4 && off.some((s) => s.t >= 100);
}

/** Hue in degrees of an RGB colour, or null when it is (nearly) grey. */
export function hueOf([r, g, b]: number[]): number | null {
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d < 4) return null;
  const h = max === r
    ? ((g - b) / d + 6) % 6
    : max === g
    ? (b - r) / d + 2
    : (r - g) / d + 4;
  return h * 60;
}

/**
 * A colour reads as the blue of the "sky" space, not the orange of sand:
 * a faint tint (14 % over the selected row's white) still leans blue.
 */
export function readsBlue(rgb: number[]): boolean {
  const h = hueOf(rgb);
  return h !== null && h >= 140 && h <= 260 && rgb[2] - rgb[0] >= 3;
}

export async function checkSpacesRc10(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (
    item: string,
    what: string,
    got: unknown,
    sev: Severity = "visible bug",
  ) =>
    f.push(
      finding("spaces-rc10", `${item}: ${what}`, JSON.stringify(got), sev),
    );
  const s: Session = await start(bin, { prefs: PREFS });
  const m = s.m;
  try {
    await sleep(3500);
    await chrome(
      m,
      `window.dispatchEvent(new CustomEvent("hune-spaces-setup",
         { detail: JSON.stringify(["Personal", "Work"]) }));`,
    );
    await sleep(2500);
    const dots = await chrome<number>(
      m,
      `return document.querySelectorAll("#hune-spaces .hune-spaces-dot").length;`,
    );
    d.dots = dots;
    if (dots < 2) {
      fail("setup", "two spaces were not made", dots, "blocks daily use");
      return;
    }

    // ---- B1: three colours and an angle from the card
    const card = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const id = window.workspacesFuncs.getSelectedWorkspaceID();
         window.dispatchEvent(new CustomEvent("hune-space-theme-open"));
         await wait(400);
         const c = document.querySelector("#hune-space-card:not(.closing) .hsc-card");
         if (!c) return { error: "no card" };
         const shown = (sel) => { const e = c.querySelector(sel); return !!e && !e.hidden && e.getClientRects().length > 0; };
         const out = { id, kinds: [...c.querySelectorAll(".hsc-seg > button")].map((b) => b.dataset.key) };
         c.querySelector('.hsc-seg [data-key="gradient"]').click();
         await wait(100);
         out.gradientRows = { stops: shown(".hsc-stops"), angle: shown(".hsc-angle"), preview: shown(".hsc-preview") };
         c.querySelector(".hsc-stop-add").click();
         await wait(50);
         c.querySelector('.hsc-colors [data-key="sage"]').click();
         c.querySelector('.hsc-stop[data-index="1"]').click();
         await wait(50);
         c.querySelector('.hsc-colors [data-key="rose"]').click();
         c.querySelector('.hsc-quick [data-angle="225"]').click();
         await wait(100);
         out.addHidden = c.querySelector(".hsc-stop-add").hidden;
         out.stopsShown = [...c.querySelectorAll(".hsc-stop")].filter((b) => !b.hidden).length;
         out.preview = getComputedStyle(c.querySelector(".hsc-preview")).backgroundImage;
         out.dial = c.querySelector(".hsc-dial").getAttribute("aria-valuenow");
         c.requestSubmit();
         await wait(900);
         const looks = JSON.parse(Services.prefs.getStringPref("hune.spaces.looks", "{}"));
         out.theme = looks[id]?.theme ?? null;
         const cs = getComputedStyle(document.documentElement);
         out.vars = Object.fromEntries(["--g1", "--gm", "--g2", "--angle"].map((v) => [v, cs.getPropertyValue(v).trim()]));
         out.root = document.documentElement.getAttribute("hune-space-theme");
         return out;
       })();`,
    );
    d.b1 = card;
    if (card.error) {
      fail("B1", "the space card does not open", card, "blocks daily use");
    } else {
      const theme = card.theme as Record<string, unknown> | null;
      const vars = card.vars as Record<string, string>;
      const rows = card.gradientRows as Record<string, boolean>;
      if (!rows.stops || !rows.angle || !rows.preview) {
        fail("B1", "gradient shows no colours, angle or preview row", rows);
      }
      if (card.stopsShown !== 3 || card.addHidden !== true) {
        fail(
          "B1",
          "three colours cannot be set (or a fourth is offered)",
          card,
        );
      }
      if (
        theme?.fill !== "gradient" || theme?.c2 !== "rose" ||
        theme?.c3 !== "sage" || theme?.angle !== 225
      ) {
        fail("B1", "3 colours and the angle are not kept on the space", theme);
      }
      if (
        card.root !== "on" || vars["--angle"] !== "225deg" ||
        new Set([vars["--g1"], vars["--gm"], vars["--g2"]]).size !== 3
      ) {
        fail("B1", "the window does not show the three colours", card);
      }
      if ((String(card.preview).match(/\d+%/g) ?? []).length < 3) {
        fail("B1", "the preview is not a three-colour gradient", card.preview);
      }
    }

    // ---- B1: the glow is its own switch, with no theme too
    const glow = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         window.dispatchEvent(new CustomEvent("hune-space-theme-open"));
         await wait(400);
         const c = document.querySelector("#hune-space-card:not(.closing) .hsc-card");
         if (!c) return { error: "no card" };
         c.querySelector('.hsc-seg [data-key="none"]').click();
         await wait(50);
         const sw = c.querySelector(".hsc-switch");
         const visible = !sw.hidden;
         if (sw.getAttribute("aria-checked") === "true") sw.click();
         c.requestSubmit();
         await wait(700);
         const root = document.documentElement;
         return { visible, noglow: root.hasAttribute("hune-space-noglow"),
           theme: root.getAttribute("hune-space-theme"),
           glow: getComputedStyle(root).getPropertyValue("--hune-glow").trim() };
       })();`,
    );
    d.b1Glow = glow;
    if (
      glow.error || !glow.visible || !glow.noglow ||
      !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(String(glow.glow))
    ) {
      fail("B1", "the glow cannot be turned off apart from the theme", glow);
    }

    // ---- B3: RC9's case, a blue space with a gradient ending in sand
    const tint = await chrome<Record<string, unknown>>(
      m,
      `${RGB}
       return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const id = window.workspacesFuncs.getSelectedWorkspaceID();
         const looks = JSON.parse(Services.prefs.getStringPref("hune.spaces.looks", "{}"));
         looks[id] = { icon: "briefcase", color: "sky", purpose: "work",
           theme: { fill: "gradient", c1: "sky", c2: "sand", angle: 135, blur: 24, transparency: 16, glow: true, follow: true } };
         Services.prefs.setStringPref("hune.spaces.looks", JSON.stringify(looks));
         gBrowser.selectedTab = gBrowser.addTrustedTab("about:newtab");
         await wait(1200);
         const tab = gBrowser.selectedTab;
         const bg = getComputedStyle(tab.querySelector(".tab-background")).backgroundColor;
         const row = document.getElementById("vertical-tabs-newtab-button");
         InspectorUtils.addPseudoClassLock(row, ":hover");
         const rowBg = getComputedStyle(row).backgroundColor;
         InspectorUtils.removePseudoClassLock(row, ":hover");
         return { label: tab.label, bg, rgb: rgbOf(bg), rowBg, rowRgb: rgbOf(rowBg),
           ink: getComputedStyle(document.documentElement).getPropertyValue("--sp-ink").trim() };
       })();`,
    );
    d.b3 = tint;
    if (!readsBlue(tint.rgb as number[])) {
      fail(
        "B3",
        "the selected New tab row is not in the blue space's colour",
        tint,
      );
    }
    const row = tint.rowRgb as number[];
    if (row[0] - row[2] > 12) {
      fail("B3", "the New tab row turns orange in a blue space", tint);
    }

    // ---- B4: the slide follows the direction of the switch
    const slide = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const root = document.documentElement;
         const box = document.getElementById("tabbrowser-arrowscrollbox");
         const read = () => ({ attr: root.getAttribute("hune-space-switching"),
           animation: getComputedStyle(box).animationName });
         // RC11 (D2): the list's shift, frame by frame, during the switch.
         const shifts = [];
         const t0 = performance.now();
         const sample = () => {
           const m = new DOMMatrix(getComputedStyle(box).transform);
           shifts.push({ t: Math.round(performance.now() - t0), x: Math.round(m.m41 * 10) / 10 });
           if (performance.now() - t0 < 600) requestAnimationFrame(sample);
         };
         const dots = document.querySelectorAll("#hune-spaces .hune-spaces-dot");
         dots[1].click();
         requestAnimationFrame(sample);
         await wait(30);
         const next = { ...read(), shifts };
         await wait(700);
         document.querySelectorAll("#hune-spaces .hune-spaces-dot")[0].click();
         await wait(30);
         const prev = read();
         await wait(700);
         return { next, prev };
       })();`,
    );
    d.b4 = slide;
    const sn = slide.next as Record<string, string>;
    const sp = slide.prev as Record<string, string>;
    if (
      sn.attr !== "next" || sp.attr !== "prev" ||
      sn.animation !== "hune-space-slide-next" ||
      sp.animation !== "hune-space-slide-prev"
    ) {
      fail("B4", "switching space does not slide by direction", slide);
    }
    if (!slideVisible(sn.shifts as unknown as Shift[])) {
      fail("D2", "the space slide is not visible frame by frame", slide);
    }

    // ---- B2: every tab of space 1 closed, space 1 stays with a new tab
    const last = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const funcs = window.workspacesFuncs;
         const ws = funcs.getSelectedWorkspaceID();
         const attr = (t) => t.getAttribute("floorpWorkspaceId");
         const others = gBrowser.tabs.filter((t) => attr(t) && attr(t) !== ws).length;
         const mine = gBrowser.tabs.filter((t) => attr(t) === ws);
         for (const t of mine) {
           gBrowser.removeTab(t, { animate: false });
           await wait(150);
         }
         await wait(1200);
         const sel = gBrowser.selectedTab;
         return { before: ws, closed: mine.length, others,
           after: funcs.getSelectedWorkspaceID(), selectedSpace: attr(sel),
           selectedHidden: sel.hidden, url: sel.linkedBrowser.currentURI.spec,
           left: gBrowser.tabs.filter((t) => attr(t) === ws).length };
       })();`,
    );
    d.b2 = last;
    if (!(last.others as number)) {
      fail("B2", "the other space has no tab: nothing to jump to", last);
    } else if (
      last.after !== last.before || last.selectedSpace !== last.before ||
      last.selectedHidden || !(last.left as number)
    ) {
      fail(
        "B2",
        "closing every tab of a space leaves it (no new tab in it)",
        last,
        "blocks daily use",
      );
    }
  } finally {
    await quit(s);
  }
}

/** The space controls and the day / night row a window shows. */
const COUNT = `
  const count = async (w) => {
    const wait = (t) => new Promise((r) => setTimeout(r, t));
    const doc = w.document;
    const shown = (e) => !!e && !e.hidden && w.getComputedStyle(e).display !== "none" && e.getClientRects().length > 0;
    const out = { theme: doc.documentElement.getAttribute("hune-theme") };
    out.spaceBar = shown(doc.getElementById("hune-spaces"));
    out.spaceButton = shown(doc.getElementById("workspaces-toolbar-button"));
    const menu = doc.getElementById("tabContextMenu");
    menu.openPopup(w.gBrowser.selectedTab, "after_start");
    for (let i = 0; i < 20 && menu.state !== "open"; i++) await wait(100);
    out.moveToSpace = shown(doc.getElementById("context_MoveTabToOtherWorkspace"));
    menu.hidePopup();
    await wait(300);
    const panel = doc.getElementById("appMenu-popup");
    w.PanelUI.show();
    for (let i = 0; i < 20 && panel?.state !== "open"; i++) await wait(150);
    await wait(300);
    out.dayNight = shown(doc.getElementById("hune-appmenu-theme"));
    w.PanelUI.hide();
    await wait(300);
    const icon = doc.querySelector(".private-browsing-indicator-icon");
    out.mark = icon ? w.getComputedStyle(icon).listStyleImage : "";
    out.spaceUi = ["spaceBar", "spaceButton", "moveToSpace", "dayNight"].filter((k) => out[k]);
    return out;
  };
`;

export async function checkPrivateSpaces(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "private-spaces",
        `B5: ${what}`,
        JSON.stringify(got),
        "visible bug",
      ),
    );
  const s: Session = await start(bin, { prefs: PREFS });
  const m = s.m;
  try {
    await sleep(3500);
    const normal = await chrome<Record<string, unknown>>(
      m,
      `${COUNT} return count(window);`,
    );
    d.normal = normal;
    const priv = await chrome<Record<string, unknown>>(
      m,
      `${COUNT}
       return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const w = OpenBrowserWindow({ private: true });
         for (let i = 0; i < 100; i++) {
           if (w.gBrowser && w.document.readyState === "complete" && w.delayedStartupPromise) break;
           await wait(200);
         }
         await w.delayedStartupPromise;
         await wait(2500);
         const out = await count(w);
         w.close();
         return out;
       })();`,
    );
    d.private = priv;
    const seen = normal.spaceUi as string[];
    if (!seen.includes("spaceBar") || !seen.includes("dayNight")) {
      fail("the count does not see the controls in a normal window", normal);
    }
    if ((priv.spaceUi as string[]).length) {
      fail("a private window shows space or day / night controls", priv);
    }
    if (priv.theme !== "night") {
      fail("a private window asked by day is not night", priv);
    }
    if (!String(priv.mark).includes("private-mark.svg")) {
      fail("the private pill does not show Hune's private mark", priv);
    }
  } finally {
    await quit(s);
  }
}
