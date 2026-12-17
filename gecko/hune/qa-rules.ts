// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: the design rules of gecko/docs/design-rules.md
// that a measurement can check (docs/prd-rc13.md, A2). Headless, one
// browser each.
//   rule-field-gap      a field and the control beside it on its row are
//                       8 px apart or more (rule 1): the top bar, the
//                       sidebar's head and the space card.
//   rule-hover-status   a tab hovered shows its close button and still draws
//                       its sound and sleep badges: as many of their pixels
//                       as at rest, and in the full list none under the
//                       close button (rule 2; RC13 B7).
//   rule-motion-settles 500 ms after each motion (icons only in and out,
//                       compact mode on and off, a space switch, the peek)
//                       no motion attribute is left on the window and every
//                       word of the sidebar and the top bar is drawn
//                       (rule 4; RC13 B1).

/// <reference path="../libs/@types/gecko/index.d.ts" />

import {
  type Finding,
  finding,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";
import { shot } from "./qa-rc13.ts";

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
};

type M = Session["m"];

async function run<T>(m: M, script: string, args: unknown[] = []): Promise<T> {
  return await m.executeScript(script, args) as T;
}

async function withHune(
  bin: string,
  prefs: Record<string, string | number | boolean>,
  fn: (m: M) => Promise<void>,
): Promise<void> {
  const s = await start(bin, { prefs: { ...QUIET, ...prefs } });
  try {
    await s.m.setContext("chrome");
    await sleep(3000);
    await fn(s.m);
  } finally {
    await quit(s);
  }
}

// ------------------------------------------------------------ rule 1

/** The least room between a field and the control beside it (rule 1). */
export const FIELD_GAP_PX = 8;

export interface RuleRect {
  l: number;
  t: number;
  r: number;
  b: number;
}

export interface Pair {
  field: string;
  control: string;
  gap: number;
}

/**
 * The control nearest a field on its left and on its right, on the same
 * row (half the smaller height shared), that is neither inside the field
 * nor around it, with the room between them.
 */
export function neighbours(
  field: RuleRect & { name: string },
  controls: (RuleRect & { name: string })[],
): Pair[] {
  const inside = (a: RuleRect, b: RuleRect) =>
    a.l >= b.l - 0.5 && a.r <= b.r + 0.5 && a.t >= b.t - 0.5 &&
    a.b <= b.b + 0.5;
  const row = (c: RuleRect) =>
    Math.min(c.b, field.b) - Math.max(c.t, field.t) >=
      Math.min(c.b - c.t, field.b - field.t) / 2;
  const out: Pair[] = [];
  const left = controls
    .filter((c) =>
      row(c) && !inside(c, field) && !inside(field, c) && c.r <= field.l + 0.5
    )
    .sort((a, b) => b.r - a.r)[0];
  const right = controls
    .filter((c) =>
      row(c) && !inside(c, field) && !inside(field, c) && c.l >= field.r - 0.5
    )
    .sort((a, b) => a.l - b.l)[0];
  if (left) {
    out.push({
      field: field.name,
      control: left.name,
      gap: Math.round(field.l - left.r),
    });
  }
  if (right) {
    out.push({
      field: field.name,
      control: right.name,
      gap: Math.round(right.l - field.r),
    });
  }
  return out;
}

/** Every visible field of a surface and the controls on its rows. */
const FIELDS = `
  const [selector] = arguments;
  const scope = document.querySelector(selector);
  if (!scope) return null;
  const name = (el) => (el.id ? "#" + el.id : el.localName) + (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\\s+/).join(".") : "");
  const box = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, name: name(el) }; };
  const shown = (el) => { const b = el.getBoundingClientRect(); const s = getComputedStyle(el);
    return b.width > 2 && b.height > 2 && s.visibility !== "hidden" && Number(s.opacity) > 0.05; };
  const fields = [...scope.querySelectorAll("input:not([type=checkbox], [type=radio], [type=range], [type=hidden]), textarea, #urlbar")]
    .filter(shown).filter((el) => !el.closest("#urlbar") || el.id === "urlbar");
  const controls = [...scope.querySelectorAll("button, toolbarbutton, [role=button], .hsc-icon, .hsc-tile, select, menulist")].filter(shown);
  return fields.map((f) => ({ field: box(f), controls: controls.filter((c) => !f.contains(c) && !c.contains(f)).map(box) }));`;

/** Rule 1: a field and the control beside it, 8 px apart or more. */
export async function checkRuleFieldGap(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  await withHune(bin, {}, async (m) => {
    const surfaces: [string, string, string][] = [
      ["top bar", "#nav-bar", ""],
      [
        "sidebar head",
        "#hune-sidebar-head",
        `Services.prefs.setStringPref("hune.urlbar.position", "sidebar");`,
      ],
      [
        "space card",
        "#hune-space-card",
        `return (async () => { Services.prefs.setStringPref("hune.urlbar.position", "top");
         window.dispatchEvent(new CustomEvent("hune-spaces-setup", { detail: JSON.stringify(["Personal", "Work"]) }));
         await new Promise((r) => setTimeout(r, 2000));
         window.dispatchEvent(new CustomEvent("hune-space-theme-open")); })();`,
      ],
    ];
    const all: Record<string, Pair[]> = {};
    for (const [label, selector, before] of surfaces) {
      if (before) {
        await run(m, before);
        await sleep(1500);
      }
      const found = await run<
        | {
          field: RuleRect & { name: string };
          controls: (RuleRect & { name: string })[];
        }[]
        | null
      >(m, FIELDS, [selector]);
      if (!found) {
        all[label] = [];
        d[`${label} missing`] = true;
        continue;
      }
      const pairs = found.flatMap((x) => neighbours(x.field, x.controls));
      all[label] = pairs;
      for (const p of pairs) {
        if (p.gap < FIELD_GAP_PX) {
          f.push(
            finding(
              "rule-field-gap",
              `${label}: ${p.field} is ${p.gap} px from ${p.control} (rule 1: ${FIELD_GAP_PX} px or more)`,
              JSON.stringify(p),
              "visible bug",
              "gecko/docs/design-rules.md",
            ),
          );
        }
      }
      await shot(m, `rule-field-gap-${label.replace(/ /g, "-")}`);
    }
    d.pairs = all;
  });
}

// ------------------------------------------------------------ rule 2

/**
 * Draws a box of the window with and without a stylesheet that hides a
 * badge: the pixels that differ are the badge as the eye gets it. Gives
 * their count and the box they span, in window pixels.
 */
const BADGE = `
  const [tabKey, hideCss, hover, wait] = arguments;
  return (async () => {
    const pause = (t) => new Promise((r) => setTimeout(r, t));
    const tab = window.__rule2[tabKey];
    const row = tab.getBoundingClientRect();
    const x = Math.floor(row.left) - 8, y = Math.floor(row.top) - 8;
    const w = Math.ceil(row.width) + 16, h = Math.ceil(row.height) + 16;
    const draw = () => {
      const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
      c.width = w; c.height = h;
      const g = c.getContext("2d");
      g.drawWindow(window, x, y, w, h, "rgb(255,0,255)");
      return g.getImageData(0, 0, w, h).data;
    };
    // :hover on the tab, as its screenshot does (locked on every element
    // down to the close button, the button read hidden in the CI).
    if (hover) InspectorUtils.addPseudoClassLock(tab, ":hover");
    await pause(wait);
    const shown = draw();
    const ov = tab.querySelector(".tab-icon-overlay");
    const os = ov ? getComputedStyle(ov) : null;
    const overlay = os ? { img: os.listStyleImage.slice(0, 60), o: os.opacity, v: os.visibility, d: os.display, w: Math.round(ov.getBoundingClientRect().width), z: os.zIndex } : null;
    const style = document.createElementNS("http://www.w3.org/1999/xhtml", "style");
    style.textContent = hideCss;
    document.documentElement.append(style);
    await pause(80);
    const hidden = draw();
    style.remove();
    const close = tab.querySelector(".tab-close-button");
    const cb = close.getBoundingClientRect();
    const cs = getComputedStyle(close);
    // The close button is there when hiding it changes pixels (the computed
    // visibility read hidden in the CI while its screenshot shows it).
    const noClose = document.createElementNS("http://www.w3.org/1999/xhtml", "style");
    noClose.textContent = ":root:root:root:root #vertical-tabs .tab-close-button { opacity: 0 !important; transition: none !important; }";
    document.documentElement.append(noClose);
    await pause(180);
    const without = draw();
    noClose.remove();
    let cn = 0;
    for (let i = 0; i < shown.length; i += 4) {
      if (Math.abs(shown[i] - without[i]) + Math.abs(shown[i + 1] - without[i + 1]) + Math.abs(shown[i + 2] - without[i + 2]) >= 24) cn++;
    }
    if (hover) InspectorUtils.removePseudoClassLock(tab, ":hover");
    let n = 0, l = 1e9, t = 1e9, r = -1, b = -1;
    for (let i = 0; i < shown.length; i += 4) {
      const d = Math.abs(shown[i] - hidden[i]) + Math.abs(shown[i + 1] - hidden[i + 1]) + Math.abs(shown[i + 2] - hidden[i + 2]);
      if (d < 24) continue;
      n++;
      const px = (i / 4) % w, py = Math.floor(i / 4 / w);
      l = Math.min(l, px); r = Math.max(r, px); t = Math.min(t, py); b = Math.max(b, py);
    }
    return { n, box: n ? { l: l + x, t: t + y, r: r + x + 1, b: b + y + 1 } : null,
      close: cn > 8 && cb.width > 0 ?{ l: cb.left, t: cb.top, r: cb.right, b: cb.bottom } : null,
      overlay,
      why: { display: cs.display, visibility: cs.visibility, w: Math.round(cb.width) },
      hovered: tab.matches(":hover") || hover,
      popupOpen: document.documentElement.hasAttribute("hune-popup-open") };
  })();`;

export interface Badge {
  n: number;
  box: RuleRect | null;
  close: RuleRect | null;
}

const overlap = (a: RuleRect, b: RuleRect) =>
  Math.min(a.r, b.r) - Math.max(a.l, b.l) > 0.5 &&
  Math.min(a.b, b.b) - Math.max(a.t, b.t) > 0.5;

/**
 * What is wrong with a badge hovered against the same badge at rest: fewer
 * than 70 % of its pixels drawn, or (in the full list) any under the
 * close button.
 */
export function badgeFaults(
  rest: Badge,
  hover: Badge,
  full: boolean,
): string[] {
  const out: string[] = [];
  if (rest.n < 6) return ["the badge is not drawn at rest"];
  if (!hover.close) out.push("hovered, the tab shows no close button");
  // Full list, the badge clear of the close button: the hover tint changes
  // its contrast, not its visibility.
  const clear = full && hover.box && hover.close &&
    !overlap(hover.box, hover.close);
  if (!clear && hover.n < rest.n * 0.7) {
    out.push(`hovered, ${hover.n} of its ${rest.n} pixels are drawn`);
  }
  if (full && hover.box && hover.close && overlap(hover.box, hover.close)) {
    out.push("hovered, the badge and the close button overlap");
  }
  return out;
}

/** Rule 2: a control shown on hover never covers a status icon (B7). */
export async function checkRuleHoverStatus(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  await withHune(bin, {}, async (m) => {
    // A tab that plays sound (the attribute Firefox sets) and one asleep.
    const ready = await run<Record<string, unknown>>(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const sound = gBrowser.addTrustedTab("data:text/html,<title>Sound</title>sound");
         const sleeper = gBrowser.addTrustedTab("data:text/html,<title>Asleep</title>asleep");
         const front = gBrowser.addTrustedTab("about:blank");
         await wait(1500);
         gBrowser.selectedTab = front;
         await wait(500);
         try { await gBrowser.explicitUnloadTabs([sleeper]); } catch (e) {}
         if (!sleeper.hasAttribute("pending")) gBrowser.discardBrowser(sleeper, true);
         sound.setAttribute("soundplaying", "true");
         window.__rule2 = { sound, sleeper };
         await wait(800);
         return { pending: sleeper.hasAttribute("pending"), sound: sound.hasAttribute("soundplaying") };
       })();`,
    );
    d.ready = ready;
    const hide = {
      sound:
        `:root:root:root:root #vertical-tabs #tabbrowser-tabs .tabbrowser-tab[soundplaying] .tab-icon-overlay { visibility: hidden !important; opacity: 0 !important; }`,
      sleeper:
        `:root:root:root:root #vertical-tabs #tabbrowser-tabs .tabbrowser-tab .tab-content::after, :root:root:root:root #vertical-tabs #tabbrowser-tabs .tabbrowser-tab .tab-icon-stack::after { visibility: hidden !important; opacity: 0 !important; }`,
    };
    for (const layout of ["full", "icons"]) {
      if (layout === "icons") {
        await run(
          m,
          `return (async () => { const st = SidebarController.getUIState();
             if (st.launcherExpanded) await SidebarController.updateUIState({ ...st, launcherExpanded: false }); return true; })();`,
        );
        await sleep(1200);
      }
      for (const key of ["sound", "sleeper"] as const) {
        if (key === "sleeper" && !ready.pending) {
          d[`${layout} ${key}`] = "Firefox refused to unload the tab";
          continue;
        }
        const rest = await run<Badge>(m, BADGE, [key, hide[key], false, 100]);
        // Icons only: the close button comes after --hune-close-delay.
        const hover = await run<Badge>(m, BADGE, [key, hide[key], true, 700]);
        d[`${layout} ${key}`] = { rest, hover };
        const faults = badgeFaults(rest, hover, layout === "full");
        if (faults.length) {
          f.push(
            finding(
              "rule-hover-status",
              `${layout === "full" ? "full list" : "icons only"}, ${
                key === "sound" ? "sound" : "sleep"
              } badge: ${faults.join("; ")}`,
              JSON.stringify({ rest, hover }),
              "visible bug",
              "hune/chrome/theme/folders.css",
            ),
          );
        }
      }
      await run(
        m,
        `InspectorUtils.addPseudoClassLock(window.__rule2.sleeper, ":hover"); return true;`,
      );
      await sleep(700);
      await shot(m, `rule-hover-status-${layout}`);
      await run(
        m,
        `InspectorUtils.removePseudoClassLock(window.__rule2.sleeper, ":hover"); return true;`,
      );
    }
  });
}

// ------------------------------------------------------------ rule 4

/** What a motion may leave on the window only while it runs. */
export const MOTION_ATTRS = [
  "hune-icons-motion",
  "hune-layout-motion",
  "hune-layout-settling",
  "hune-space-switching",
];

/** The words of the sidebar and the top bar, as the eye gets them. */
const SETTLED = `
  const [attrs] = arguments;
  const root = document.documentElement;
  const seen = (el) => {
    const b = el.getBoundingClientRect();
    if (b.width < 1 || b.height < 1) return null;
    let o = 1;
    for (let e = el; e && e !== root; e = e.parentElement) {
      const s = getComputedStyle(e);
      o *= Number(s.opacity);
    }
    return { o: Math.round(o * 100) / 100, v: getComputedStyle(el).visibility };
  };
  const words = [
    ...[...gBrowser.visibleTabs].filter((t) => !t.pinned).map((t) => t.querySelector(".tab-label-container")),
    document.querySelector("#vertical-tabs-newtab-button > .toolbarbutton-text"),
    document.querySelector("#hune-spaces .hune-spaces-label"),
    document.getElementById("urlbar-input"),
  ].filter(Boolean);
  const compact = root.getAttribute("hune-compact") === "true";
  const out = { left: attrs.filter((a) => root.hasAttribute(a)), hidden: [] };
  for (const el of words) {
    const s = seen(el);
    if (!s) continue;
    // Compact mode hides the bars on purpose: only what is in view counts.
    if (compact && el.closest("#sidebar-container") && !root.hasAttribute("hune-sidebar-peek")) continue;
    if (compact && el.closest("#navigator-toolbox") && root.getAttribute("hune-compact-mode") !== "left" && !root.hasAttribute("hune-topbar-peek")) continue;
    if (s.o < 0.99 || s.v !== "visible") out.hidden.push({ el: el.id || el.className || el.localName, ...s });
  }
  return out;`;

/** Rule 4: nothing keeps a transient hidden state after its motion. */
export async function checkRuleMotionSettles(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  await withHune(bin, {}, async (m) => {
    await run(
      m,
      `window.dispatchEvent(new CustomEvent("hune-spaces-setup", { detail: JSON.stringify(["Personal", "Work"]) }));
       for (let i = 0; i < 2; i++) gBrowser.addTrustedTab("about:robots");`,
    );
    await sleep(2500);
    const motions: [string, string][] = [
      [
        "icons only in",
        `const st = SidebarController.getUIState(); SidebarController.updateUIState({ ...st, launcherExpanded: false });`,
      ],
      [
        "icons only out",
        `const st = SidebarController.getUIState(); SidebarController.updateUIState({ ...st, launcherExpanded: true });`,
      ],
      [
        "compact on",
        `Services.prefs.setBoolPref("hune.compact.enabled", true);`,
      ],
      [
        "peek in",
        `document.documentElement.setAttribute("hune-sidebar-peek", "");`,
      ],
      [
        "peek out",
        `document.documentElement.removeAttribute("hune-sidebar-peek");`,
      ],
      [
        "compact off",
        `Services.prefs.setBoolPref("hune.compact.enabled", false);`,
      ],
      [
        "space switch",
        `document.querySelectorAll("#hune-spaces .hune-spaces-dot")[1]?.click();`,
      ],
      [
        "space back",
        `document.querySelectorAll("#hune-spaces .hune-spaces-dot")[0]?.click();`,
      ],
    ];
    for (const [what, script] of motions) {
      await run(m, script);
      await sleep(500);
      const s = await run<{ left: string[]; hidden: unknown[] }>(
        m,
        SETTLED,
        [MOTION_ATTRS],
      );
      d[what] = s;
      if (s.left.length || s.hidden.length) {
        await shot(m, `rule-motion-${what.replace(/ /g, "-")}`);
        f.push(
          finding(
            "rule-motion-settles",
            `${what}: 500 ms later ${
              s.left.length ? `the window still has ${s.left.join(", ")}` : ""
            }${s.left.length && s.hidden.length ? " and " : ""}${
              s.hidden.length ? `${s.hidden.length} word(s) are not drawn` : ""
            } (rule 4)`,
            JSON.stringify(s),
            "visible bug",
            "gecko/docs/design-rules.md",
          ),
        );
      }
      await sleep(400);
    }
  });
}
