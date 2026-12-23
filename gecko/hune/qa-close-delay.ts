// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts for #138.
//   tab-close-delay  icons only, day and night. Every tab, the one in
//                    front and the tabs of a folder included: the favicon
//                    stays, the chip is in the tile's top left (the status
//                    badges are top right) and shows after
//                    --hune-close-delay, a click
//                    100 ms after the pointer reached the chip selects the
//                    tab, one 350 ms after closes it. A sleeping tab and a
//                    tab with sound, rest and hovered, are measured and
//                    drawn to screenshots.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import { type Finding, finding, OUT, quit, sleep, start } from "./qa-core.ts";

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "intl.locale.requested": "en-US",
};

const SETUP = `
  return (async () => {
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    document.getElementById("hune-layout-compact-icons")?.doCommand();
    await wait(1500);
    const mk = (t) => gBrowser.addTrustedTab("data:text/html,<title>" + t + "</title>" + t);
    const tabs = { front: mk("front"), back: mk("back"), sleeper: mk("sleeper"), sound: mk("sound"), both: mk("both"), inside: mk("inside") };
    await wait(1500);
    gBrowser.addTabGroup([tabs.inside], { label: "QA folder" });
    gBrowser.selectedTab = tabs.front;
    await wait(500);
    gBrowser.discardBrowser(tabs.sleeper, { forceDiscard: true });
    gBrowser.discardBrowser(tabs.both, { forceDiscard: true });
    tabs.sound.setAttribute("soundplaying", "true");
    tabs.both.setAttribute("soundplaying", "true");
    window.__close = tabs;
    return document.getElementById("tabbrowser-tabs").hasAttribute("expanded");
  })();`;

const PROBE = `
  const [key] = arguments;
  return (async () => {
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    if (key !== "front") { gBrowser.selectedTab = window.__close.front; await wait(400); }
    const tab = window.__close[key];
    const chip = tab.querySelector(".tab-close-button");
    const img = tab.querySelector(".tab-icon-image");
    const box = (el) => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(Math.round); };
    const tb = tab.getBoundingClientRect();
    const cs = () => getComputedStyle(chip);
    const seen = () => cs().visibility === "visible" && Number(cs().opacity) > 0.5;
    const delay = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--hune-close-delay"));
    const read = () => ({ seen: seen(), imgOpacity: getComputedStyle(img).opacity });
    const out = { delay, rest: read() };
    InspectorUtils.addPseudoClassLock(tab, ":hover");
    await wait(30);
    out.at0 = read();
    await wait(delay + 300);
    out.after = read();
    // The drawn disc (UX 08-4): the button's box less the transparent
    // border that widens its target and the 1 px ring inside it.
    const cb = chip.getBoundingClientRect(), ccs = getComputedStyle(chip);
    const bl = parseFloat(ccs.borderLeftWidth), bt = parseFloat(ccs.borderTopWidth);
    const br = parseFloat(ccs.borderRightWidth), bb = parseFloat(ccs.borderBottomWidth);
    const ring = bl || bt ? 1 : 0;
    const c = [cb.left + bl + ring, cb.top + bt + ring, cb.width - bl - br - 2 * ring, cb.height - bt - bb - 2 * ring].map(Math.round);
    out.chip = c;
    out.corner = [c[0] - Math.round(tb.left), c[1] - Math.round(tb.top)];
    const stack = tab.querySelector(".tab-icon-stack");
    const sb = stack.getBoundingClientRect();
    const moonCs = getComputedStyle(stack, "::after");
    const moonOn = moonCs.content !== "none" && parseFloat(moonCs.width) > 0;
    out.moon = moonOn ? [sb.left + parseFloat(moonCs.left), sb.top + parseFloat(moonCs.top), parseFloat(moonCs.width), parseFloat(moonCs.height)].map(Math.round) : null;
    out.chipAbs = [c[0], c[1], c[2], c[3]];
    out.dir = getComputedStyle(tab).direction;
    const badge = tab.querySelector(".tab-icon-overlay");
    out.badge = badge && getComputedStyle(badge).display !== "none" ? box(badge) : null;
    out.z = { chip: cs().zIndex, moon: moonCs.zIndex, badge: badge ? getComputedStyle(badge).zIndex : "auto" };
    out.tab = box(tab);
    // Everything that paints a background in the tab, for the proof log.
    const paints = [];
    const walk = (root) => {
      for (const el of [root, ...root.querySelectorAll("*")]) {
        for (const ps of [null, "::before", "::after"]) {
          const c = getComputedStyle(el, ps);
          const clear = c.backgroundColor === "rgba(0, 0, 0, 0)" || c.backgroundColor === "transparent";
          if (clear && c.backgroundImage === "none") continue;
          if (ps && c.content === "none") continue;
          paints.push({ el: el.localName + "." + String(el.className?.baseVal ?? el.className).slice(0, 40) + (ps ?? ""),
            bg: c.backgroundColor, img: c.backgroundImage.slice(0, 50), box: box(el), w: c.width, h: c.height, op: c.opacity, vis: c.visibility });
        }
        if (el.shadowRoot) walk2(el.shadowRoot);
      }
    };
    const walk2 = (sr) => { for (const el of sr.querySelectorAll("*")) { const c = getComputedStyle(el); paints.push({ el: "shadow:" + el.localName + "." + String(el.className).slice(0, 30), bg: c.backgroundColor, img: c.backgroundImage.slice(0, 50), box: box(el), op: c.opacity }); } };
    walk(tab);
    out.paints = paints;
    out.chipBgImage = getComputedStyle(chip).backgroundImage;
    InspectorUtils.removePseudoClassLock(tab, ":hover");
    return out;
  })();`;

const CLICK = `
  const [key, waitMs] = arguments;
  return (async () => {
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    // The tab must not be the one in front: the guard is for the others.
    gBrowser.selectedTab = window.__close.front;
    await wait(300);
    const tab = window.__close[key];
    const chip = tab.querySelector(".tab-close-button");
    const front = gBrowser.selectedTab === tab;
    chip.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: tab }));
    await wait(waitMs);
    chip.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await wait(600);
    return { open: tab.isConnected && !tab.closing, selected: gBrowser.selectedTab === tab, front };
  })();`;

const ROWS = `
  return (async () => {
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    document.getElementById("hune-layout-compact-off")?.doCommand();
    await wait(1500);
    const tabs = document.getElementById("tabbrowser-tabs");
    const token = getComputedStyle(document.documentElement).getPropertyValue("--hune-close-delay-row").trim();
    const delay = parseFloat(token) * (token.endsWith("ms") ? 1 : 1000);
    gBrowser.selectedTab = window.__close.front;
    await wait(300);
    const out = { expanded: tabs.hasAttribute("expanded"), delay, rows: {} };
    for (const key of ["front", "sound"]) {
      const tab = window.__close[key];
      const close = tab.querySelector(".tab-close-button");
      const read = () => { const c = getComputedStyle(close); return { visibility: c.visibility, margin: c.marginInlineEnd }; };
      const rest = read();
      InspectorUtils.addPseudoClassLock(tab, ":hover");
      await wait(30);
      const at0 = read();
      await wait(delay + 300);
      const after = read();
      InspectorUtils.removePseudoClassLock(tab, ":hover");
      out.rows[key] = { selected: tab.selected, rest, at0, after };
    }
    document.getElementById("hune-layout-compact-icons")?.doCommand();
    await wait(1500);
    return out;
  })();`;

// The full list, a tab that sleeps and makes sound, hovered: the sound badge
// on the icon, the sleep disc and the x at the end of the row, same disc
// size, none over another.
const ROWBADGES_ON = `
  return (async () => {
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    document.getElementById("hune-layout-compact-off")?.doCommand();
    await wait(1500);
    gBrowser.selectedTab = window.__close.front;
    await wait(300);
    const tab = window.__close.both;
    InspectorUtils.addPseudoClassLock(tab, ":hover");
    await wait(600);
    const abs = (el) => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(Math.round); };
    const moonCs = getComputedStyle(tab.querySelector(".tab-icon-stack"), "::after");
    const content = tab.querySelector(".tab-content");
    const cb = abs(content);
    const sound = tab.querySelector(".tab-icon-overlay");
    const x = tab.querySelector(".tab-close-button");
    return { expanded: document.getElementById("tabbrowser-tabs").hasAttribute("expanded"),
      moonOn: moonCs.content !== "none", moonW: parseFloat(moonCs.width), moonH: parseFloat(moonCs.height),
      sound: abs(sound), x: abs(x), content: cb, soundBg: getComputedStyle(sound).backgroundColor,
      moonBg: moonCs.backgroundColor };
  })();`;
const ROWBADGES_OFF = `
  return (async () => {
    InspectorUtils.removePseudoClassLock(window.__close.both, ":hover");
    document.getElementById("hune-layout-compact-icons")?.doCommand();
    await new Promise((ok) => setTimeout(ok, 1500));
    return true;
  })();`;

interface RowsProbe {
  expanded: boolean;
  delay: number;
  rows: Record<
    string,
    {
      selected: boolean;
      rest: { visibility: string; margin: string };
      at0: { visibility: string; margin: string };
      after: { visibility: string; margin: string };
    }
  >;
}

interface Read {
  seen: boolean;
  imgOpacity: string;
}

interface Probe {
  delay: number;
  rest: Read;
  at0: Read;
  after: Read;
  chip: number[];
  corner: number[];
  badge: number[] | null;
  moon: number[] | null;
  chipAbs: number[];
  dir: string;
  tab: number[];
  chipBgImage: string;
  z: { chip: string; moon: string; badge: string };
}

export async function checkTabCloseDelay(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "tab-close-delay",
        what,
        JSON.stringify(got).slice(0, 4000),
        "visible bug",
        "hune/chrome/theme/folders.css",
      ),
    );
  for (const mode of ["day", "night"]) {
    const s = await start(bin, {
      prefs: { ...QUIET, "hune.theme.mode": mode },
    });
    const m = s.m;
    try {
      await m.setContext("chrome");
      await sleep(3000);
      const expanded = await m.executeScript(SETUP) as boolean;
      if (expanded) {
        bad(`${mode}: the sidebar did not go to icons only`, expanded);
        continue;
      }
      const probe = async (key: string) =>
        await m.executeScript(PROBE, [key]) as Probe;
      const front = await probe("front");
      const back = await probe("back");
      const inside = await probe("inside");
      d[mode] = { front, back, inside };
      if (front.delay !== 250) {
        bad(`${mode}: --hune-close-delay is ${front.delay}, not 250`, front);
      }
      for (
        const [name, r] of [["front", front], ["back", back], [
          "inside",
          inside,
        ]] as const
      ) {
        // The x is the button's list-style-image. A background layer of its
        // own draws a rectangle behind it (a solid 10 px column, seen in the
        // proof screenshots): none is allowed.
        if (r.chipBgImage !== "none") {
          bad(`${mode}: ${name}: the close button has a background image`, r);
        }
      }
      for (
        const [name, r] of [["front", front], ["back", back], [
          "inside",
          inside,
        ]] as const
      ) {
        if (Math.abs(r.chip[2] - 13) > 1 || Math.abs(r.chip[3] - 13) > 1) {
          bad(`${mode}: ${name}: the chip is not the 13 px disc`, r);
        }
        if (!r.after.seen) bad(`${mode}: ${name}: no chip under hover`, r);
        if (Number(r.after.imgOpacity) < 0.9) {
          bad(`${mode}: ${name}: the favicon fades under hover`, r);
        }
        if (r.corner[0] > 8 || r.corner[1] > 8 || r.chip[2] > 16) {
          bad(`${mode}: ${name}: the chip is not in the tile's top left`, r);
        }
      }
      const early = await m.executeScript(CLICK, ["back", 100]) as Record<
        string,
        boolean
      >;
      if (early.front || !early.open || !early.selected) {
        bad(`${mode}: a click 100 ms after the chip was reached`, early);
      }
      const late = await m.executeScript(CLICK, ["back", 350]) as Record<
        string,
        boolean
      >;
      if (late.front || late.open) {
        bad(`${mode}: a click 350 ms after the chip was reached`, late);
      }
      // A tab of a folder is not exempt: its chip guards the click too.
      const inEarly = await m.executeScript(CLICK, ["inside", 100]) as Record<
        string,
        boolean
      >;
      if (inEarly.front || !inEarly.open || !inEarly.selected) {
        bad(
          `${mode}: a click 100 ms after a folder tab's chip was reached`,
          inEarly,
        );
      }
      const frontEarly = await m.executeScript(CLICK, ["front", 100]) as Record<
        string,
        boolean
      >;
      if (!frontEarly.open || !frontEarly.selected) {
        bad(
          `${mode}: a click 100 ms after the front tab's chip was reached`,
          frontEarly,
        );
      }
      d[`${mode}-clicks`] = { early, late, inEarly, frontEarly };
      if (mode === "day") {
        // The full list keeps what the PR set: the x of a hovered row waits
        // --hune-close-delay-row, and stays clear of the edge (6 px, 12 px on
        // the tab in front).
        const rows = await m.executeScript(ROWS) as RowsProbe;
        d.rows = rows;
        if (!rows.expanded) bad("the full list did not open", rows);
        if (rows.delay !== 150) {
          bad(`--hune-close-delay-row is ${rows.delay}, not 150`, rows);
        }
        const sound = rows.rows.sound;
        if (sound.at0.visibility !== "hidden") {
          bad("full list: the x of a hovered row is a target at once", sound);
        }
        if (sound.after.visibility !== "visible") {
          bad("full list: the x never shows after the delay", sound);
        }
        if (sound.after.margin !== "8px") {
          bad(
            `full list: the x's margin is ${sound.after.margin}, not 8px`,
            sound,
          );
        }
        const front = rows.rows.front;
        if (front.rest.visibility !== "visible") {
          bad("full list: the tab in front has no x at rest", front);
        }
        if (front.after.margin !== "8px") {
          bad(
            `full list: the front tab's margin is ${front.after.margin}, not 8px (one inset on every row, #231)`,
            front,
          );
        }
      }
      // The clicks above selected other tabs: the tab in front is "front".
      await m.executeScript(
        `gBrowser.selectedTab = window.__close.front; return true;`,
      );
      await sleep(500);
      for (const key of ["front", "back", "inside"]) {
        await m.executeScript(
          `InspectorUtils.addPseudoClassLock(window.__close[arguments[0]], ":hover"); return true;`,
          [key],
        );
        await sleep(600);
        await shot(m, `close-${mode}-${key}-hover`);
        await m.executeScript(
          `InspectorUtils.removePseudoClassLock(window.__close[arguments[0]], ":hover"); return true;`,
          [key],
        );
      }
      // Full list: the sleeping tab with sound, hovered (day and night).
      {
        const rb = await m.executeScript(ROWBADGES_ON) as {
          expanded: boolean;
          moonOn: boolean;
          moonW: number;
          moonH: number;
          sound: number[];
          x: number[];
        };
        d[`${mode}-row-badges`] = rb;
        if (!rb.expanded) bad(`${mode}: the full list did not open`, rb);
        if (!rb.moonOn) bad(`${mode}: full list: no sleep badge`, rb);
        if (Math.abs(rb.moonW - 13) > 1 || Math.abs(rb.moonH - 13) > 1) {
          bad(`${mode}: full list: the sleep badge is not 13x13`, rb);
        }
        if (Math.abs(rb.sound[2] - 13) > 1 || Math.abs(rb.sound[3] - 13) > 1) {
          bad(`${mode}: full list: the sound badge is not 13x13`, rb);
        }
        if (meets(rb.sound, rb.x)) {
          bad(`${mode}: full list: the sound badge and the x overlap`, rb);
        }
        await shot(m, `close-${mode}-rows-both`);
        await m.executeScript(ROWBADGES_OFF);
      }
      for (const key of ["sleeper", "sound", "both"]) {
        const r = await probe(key);
        d[`${mode}-${key}`] = r;
        const clash = badgeClash(r);
        if (clash) bad(`${mode}: ${key}: the chip covers the ${clash}`, r);
        // The chip, the sleep badge and the sound badge are one disc size,
        // never overlap each other, and the chip is drawn above the others.
        const discs: [string, number[]][] = [["chip", r.chipAbs]];
        if (r.moon) discs.push(["moon", r.moon]);
        if (r.badge) discs.push(["sound", r.badge]);
        for (const [dn, b] of discs) {
          if (Math.abs(b[2] - 13) > 1 || Math.abs(b[3] - 13) > 1) {
            bad(
              `${mode}: ${key}: the ${dn} badge is ${b[2]}x${b[3]}, not 13x13`,
              r,
            );
          }
        }
        for (let i = 0; i < discs.length; i++) {
          for (let j = i + 1; j < discs.length; j++) {
            if (meets(discs[i][1], discs[j][1])) {
              bad(
                `${mode}: ${key}: the ${discs[i][0]} and ${
                  discs[j][0]
                } badges overlap`,
                r,
              );
            }
          }
        }
        if (
          Number(r.z.chip) <=
            Math.max(Number(r.z.moon) || 0, Number(r.z.badge) || 0)
        ) {
          bad(`${mode}: ${key}: the chip is not drawn above the badges`, r);
        }
        if (key === "both" && (!r.moon || !r.badge)) {
          bad(`${mode}: both: the sleeping tab with sound lacks a badge`, r);
        }
        if (key === "sleeper" && !r.moon) {
          bad(`${mode}: the sleeping tab shows no moon to measure`, r);
        }
        await m.executeScript(
          `InspectorUtils.addPseudoClassLock(window.__close[arguments[0]], ":hover"); return true;`,
          [key],
        );
        await sleep(500);
        await shot(m, `close-${mode}-${key}-hover`);
        await m.executeScript(
          `InspectorUtils.removePseudoClassLock(window.__close[arguments[0]], ":hover"); return true;`,
          [key],
        );
      }
      await sleep(500);
      await shot(m, `close-${mode}-rest`);
      if (mode === "day") {
        // Right to left (Arabic ships): the chip and the badges keep their
        // corners, so they still never meet.
        await m.executeScript(
          `document.documentElement.style.direction = "rtl"; return true;`,
        );
        await sleep(800);
        for (const key of ["sleeper", "sound", "both"]) {
          const r = await probe(key);
          d[`rtl-${key}`] = r;
          if (r.dir !== "rtl") bad("the window did not go right to left", r);
          const clash = badgeClash(r);
          if (clash) bad(`rtl: ${key}: the chip covers the ${clash}`, r);
          await m.executeScript(
            `InspectorUtils.addPseudoClassLock(window.__close[arguments[0]], ":hover"); return true;`,
            [key],
          );
          await sleep(500);
          await shot(m, `close-rtl-${key}-hover`);
          await m.executeScript(
            `InspectorUtils.removePseudoClassLock(window.__close[arguments[0]], ":hover"); return true;`,
            [key],
          );
        }
        await m.executeScript(
          `document.documentElement.style.direction = ""; return true;`,
        );
      }
    } finally {
      await quit(s);
    }
  }
}

const meets = (a: number[], b: number[]) =>
  a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] &&
  b[1] < a[1] + a[3];

/** "moon" or "badge" when the chip meets it (absolute boxes), else null. */
function badgeClash(r: Probe): string | null {
  if (r.moon && meets(r.chipAbs, r.moon)) return "moon";
  if (r.badge && meets(r.chipAbs, r.badge)) return "badge";
  return null;
}

async function shot(
  m: { takeScreenshot(o: { full: boolean }): Promise<Uint8Array> },
  name: string,
): Promise<void> {
  try {
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await Deno.writeFile(
      path.join(OUT, "shots", `${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
  } catch (_) {
    // A screenshot is for the eyes, not a verdict.
  }
}
