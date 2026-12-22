// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: Thomas's hand test of RC18 (RC19).
//   rc19-folder-fold   icons only (shot 83): a folder of two tabs and a tab
//                      outside it; the folder opened, its second tab
//                      selected, the folder folded. Only the selected tab
//                      of the folder stays, nothing under it before the
//                      next tab (Firefox's "+1" row with its line read as a
//                      tab that did not go), a "+N" shown would say the
//                      right number inside the column, uncut. The same in
//                      the full sidebar; day and night; shots
//   rc19-site-panel    the shield's panel (shots 84, 85) in French and
//                      English, day and night: no row or button taller than
//                      40 px, the back button of the trackers' view 36 px
//                      at most, "Show all" a small pill, the card 12 px
//                      inside, a narrower panel, rows in 13 px type; RC18's
//                      line, column, single card and uncut connection kept
//   rc19-private-icon  the private window (shot 86): hune.exe's icon group
//                      5, which Gecko gives a private window, is Hune's
//                      private icon; on CI the private window's own icon,
//                      read from Windows, is it; the window's private mark
//                      is Hune's, shown at 16 px; shots

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import {
  type Finding,
  finding,
  OUT,
  poll,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";
import { activate, screenPng } from "./qa-rc14.ts";
import { ROW_SPACE } from "./qa-rc17spacing.ts";
import { PANEL, type PanelMeasure, sitePanelFaults } from "./qa-rc18.ts";
import { realPointer } from "./qa-sidebar.ts";
import {
  parseIco,
  PRIVATE_ICON_GROUP,
  readIconGroups,
  sameImages,
} from "./exe-icons.ts";

type M = Session["m"];

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "ui.key.menuAccessKeyFocuses": false,
};

const PRIVATE_ICO = path.fromFileUrl(
  new URL("./branding/icons/private/private.ico", import.meta.url),
);
/** The .ico's 32 px image as a PNG: System.Drawing misreads the .ico. */
const PRIVATE_PNG = path.fromFileUrl(
  new URL("./branding/icons/private/icon32.png", import.meta.url),
);

async function chrome<T>(m: M, script: string, args: unknown[] = []) {
  await m.setContext("chrome");
  return await m.executeScript(script, args) as T;
}

async function shot(m: M, name: string): Promise<void> {
  try {
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await Deno.writeFile(
      path.join(OUT, "shots", `rc19-${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
  } catch { /* a shot is evidence, not the check */ }
}

/** The screen under a rectangle of CSS px of the screen, as a named shot. */
async function screenShot(
  rect: { x: number; y: number; w: number; h: number; dpr: number },
  name: string,
): Promise<string> {
  try {
    const k = rect.dpr;
    const file = await screenPng(
      Math.round(rect.x * k),
      Math.round(rect.y * k),
      Math.max(1, Math.round(rect.w * k)),
      Math.max(1, Math.round(rect.h * k)),
    );
    const to = path.join(OUT, "shots", `rc19-${name}.png`);
    await Deno.rename(file, to);
    return path.basename(to);
  } catch (e) {
    return `no shot: ${e instanceof Error ? e.message : e}`;
  }
}

// ------------------------------------------------------------ folder fold

/** Thomas's tabs: a folder of two tabs, then one tab outside it. */
const FOLDER_SETUP = `
  const [icons] = arguments;
  return (async () => {
    const wait = (t) => new Promise((r) => setTimeout(r, t));
    const st = SidebarController.getUIState();
    if (st.launcherExpanded === icons) await SidebarController.updateUIState({ ...st, launcherExpanded: !icons });
    for (const g of gBrowser.getAllTabGroups()) gBrowser.removeTabGroup(g);
    await wait(300);
    const keep = gBrowser.addTrustedTab("about:blank");
    gBrowser.selectedTab = keep;
    gBrowser.removeTabs(gBrowser.tabs.filter((t) => t !== keep && !t.pinned));
    await wait(500);
    const add = (t) => gBrowser.addTrustedTab("data:text/html,<title>" + t + "</title>" + t);
    const inside = [add("In folder 1"), add("In folder 2")];
    const after = add("Outside");
    gBrowser.removeTab(keep);
    await wait(1200);
    const g = gBrowser.addTabGroup(inside, { label: "Folder", insertBefore: inside[0] });
    Services.prefs.setStringPref("hune.tabs.folders", JSON.stringify({ [g.id]: { color: "#c0633a", icon: "star" } }));
    g.collapsed = false;
    gBrowser.selectedTab = after;
    await wait(1200);
    window.__rc19 = { g, inside, after };
    const a = inside[0].getBoundingClientRect(), b = inside[1].getBoundingClientRect();
    return { iconsOnly: !document.getElementById("tabbrowser-tabs").hasAttribute("expanded"), openGap: b.top - a.bottom };
  })();`;

/** The folded folder: what of it is shown, and the pixels under its tab. */
const FOLD_READ = `
  const { g, inside, after } = window.__rc19;
  const strip = document.getElementById("tabbrowser-tabs");
  const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  const shown = (el) => { const b = el.getBoundingClientRect(); if (b.width < 1 || b.height < 1) return false; const s = getComputedStyle(el); return s.visibility === "visible" && s.display !== "none" && parseFloat(s.opacity) > 0.1; };
  const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
  c.width = c.height = 1;
  const k = c.getContext("2d");
  const px = (x, y) => { k.drawWindow(window, Math.floor(x), Math.floor(y), 1, 1, "rgb(255,0,255)"); return [...k.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const head = g.querySelector(":scope > .tab-group-label-container");
  const counter = g.querySelector(".tab-group-overflow-count-container");
  const label = counter?.querySelector(".tab-group-overflow-count") ?? counter;
  const sel = inside.find((t) => t.selected);
  const h = r(head);
  const out = { collapsed: g.collapsed, iconsOnly: !strip.hasAttribute("expanded"),
    head: h, column: { l: h.l, r: h.r }, total: inside.length,
    shownInside: inside.filter(shown).map((t) => inside.indexOf(t)),
    selIndex: inside.indexOf(sel), sel: sel && shown(sel) ? r(sel) : null,
    after: r(after), counter: null, bg: null, marks: [] };
  if (counter && shown(counter)) {
    const ls = label.getBoundingClientRect();
    out.counter = { box: r(counter), label: r(label), text: label.textContent.trim(),
      cut: label.scrollWidth > label.clientWidth + 1 || ls.right > h.r + 1 || ls.left < h.l - 1,
      tip: label.getAttribute("tooltiptext") || counter.getAttribute("tooltiptext") || label.getAttribute("title") || "" };
  }
  const a = out.after;
  out.bg = px((h.l + h.r) / 2, a.b + 10);
  const top = out.sel ? out.sel.b : h.b;
  const xs = [h.l + 4, (h.l + h.r) / 2, h.r - 6];
  for (let y = top + 1; y < a.t - 1; y += 1) for (const x of xs) out.marks.push(px(x, y));
  return out;`;

type Px = number[];
interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}

export interface FolderFoldRead {
  collapsed: boolean;
  iconsOnly: boolean;
  head: Box;
  column: { l: number; r: number };
  total: number;
  shownInside: number[];
  selIndex: number;
  sel: Box | null;
  after: Box;
  counter:
    | { box: Box; label: Box; text: string; cut: boolean; tip: string }
    | null;
  bg: Px;
  marks: Px[];
}

const apart = (a: Px, b: Px) =>
  Math.max(...a.map((v, i) => Math.abs(v - (b[i] ?? 0))));

/**
 * What is wrong with a folded folder whose selected tab stays (pure):
 * another of its tabs still shown, the selected one gone, a "+N" that says
 * the wrong number, sits outside its column or is cut, and anything drawn
 * between the selected tab and the next tab, or more room there than
 * between two tabs (`openGap`).
 */
export function foldedFolderFaults(
  x: FolderFoldRead,
  openGap: number,
): string[] {
  const out: string[] = [];
  if (!x.collapsed) return ["the folder did not fold"];
  if (!x.sel) out.push("the selected tab of the folder is not shown");
  const others = x.shownInside.filter((i) => i !== x.selIndex);
  if (others.length) {
    out.push(
      `${others.length} other tab(s) of the folded folder still shown (${
        others.join(", ")
      })`,
    );
  }
  const hidden = x.total - x.shownInside.length;
  if (x.counter) {
    const n = Number(/(\d+)/.exec(x.counter.text)?.[1] ?? NaN);
    if (n !== hidden) {
      out.push(`"${x.counter.text}" shown for ${hidden} hidden tab(s)`);
    }
    if (x.counter.cut) {
      out.push(`"${x.counter.text}" is cut or out of the folder's column`);
    }
    out.push(
      `a "${x.counter.text}" row stands under the selected tab (${
        Math.round(x.counter.box.b - x.counter.box.t)
      } px)`,
    );
  }
  const top = x.sel ? x.sel.b : x.head.b;
  const gap = x.after.t - top;
  // The plate keeps half the row space outside it (rc17-spacing): 2 px
  // when this check was written, 3 px since UX 03-6.
  if (gap > openGap + ROW_SPACE / 2) {
    out.push(
      `${Math.round(gap)} px before the next tab, ${
        Math.round(openGap)
      } px between two tabs`,
    );
  }
  const drawn = x.marks.filter((p) => apart(p, x.bg) > 24).length;
  if (drawn > 2) {
    out.push(`${drawn} pixels drawn between the selected tab and the next`);
  }
  return out;
}

export async function checkRc19FolderFold(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "rc19-folder-fold",
        what,
        JSON.stringify(got).slice(0, 4000),
        "visible bug",
        "hune/chrome/theme/folders.css",
      ),
    );
  for (const theme of ["night", "day"]) {
    const s = await start(bin, {
      prefs: { ...QUIET, "hune.theme.mode": theme },
    });
    const { m } = s;
    try {
      await sleep(3000);
      for (const icons of [true, false]) {
        const tag = `${theme}, ${icons ? "icons only" : "full sidebar"}`;
        const set = await chrome<{ iconsOnly: boolean; openGap: number }>(
          m,
          FOLDER_SETUP,
          [icons],
        );
        if (set.iconsOnly !== icons) {
          bad(
            `${tag}: the sidebar is not ${icons ? "icons only" : "full"}`,
            set,
          );
          continue;
        }
        // Thomas's steps: the folder open, its second tab clicked, folded.
        await chrome(
          m,
          `const { inside } = window.__rc19; gBrowser.selectedTab = inside[1]; return true;`,
        );
        await sleep(700);
        await chrome(m, `window.__rc19.g.collapsed = true; return true;`);
        await sleep(1200);
        const x = await chrome<FolderFoldRead>(m, FOLD_READ);
        await shot(m, `fold-${theme}-${icons ? "icons" : "full"}`);
        const faults = foldedFolderFaults(x, set.openGap);
        d[tag] = { ...x, marks: x.marks.length, openGap: set.openGap, faults };
        if (faults.length) bad(`${tag}: ${faults.join("; ")}`, d[tag]);
        // Unfolded again, both tabs are back.
        await chrome(m, `window.__rc19.g.collapsed = false; return true;`);
        await sleep(900);
        const open = await chrome<FolderFoldRead>(m, FOLD_READ);
        if (open.shownInside.length !== open.total) {
          bad(`${tag}: unfolded, ${open.shownInside.length} of 2 tabs shown`, {
            ...open,
            marks: open.marks.length,
          });
        }
      }
    } finally {
      await quit(s);
    }
  }
}

// ------------------------------------------------------------ site panel

/** Sizes of the open panel's view: rows, buttons, pill, card, width. */
const SIZES = `
  const p = document.getElementById("trustpanel-popup");
  if (!p || p.state !== "open") return { state: p?.state ?? "none" };
  const view = [...p.querySelectorAll("panelview")].find((v) => v.getAttribute("visible") === "true" && v.getBoundingClientRect().height > 0) ?? p;
  const shown = (e) => e && e.getClientRects().length > 0 && getComputedStyle(e).visibility === "visible" && e.getBoundingClientRect().width > 2;
  const R = (e) => { const b = e.getBoundingClientRect(); return { w: Math.round(b.width * 10) / 10, h: Math.round(b.height * 10) / 10 }; };
  const rows = [];
  for (const b of view.querySelectorAll("toolbarbutton, .subviewbutton")) {
    if (!shown(b) || b.closest("moz-button-group")) continue;
    rows.push({ id: b.id || [...b.classList].slice(0, 2).join("."), back: b.classList.contains("subviewbutton-back"), ...R(b), font: parseFloat(getComputedStyle(b).fontSize) });
  }
  // moz-button draws its pill and words in its [part="button"] span (inside
  // its bare <button>, which keeps the panel's 13 px); moz-toggle in its button.
  const inner = (sel) => { const host = view.querySelector(sel); const b = host?.shadowRoot?.querySelector('[part~="button"]') ?? host?.shadowRoot?.querySelector("button"); const words = b?.querySelector('[part~="moz-button-label"]') ?? b; return b && shown(b) ? { ...R(b), font: parseFloat(getComputedStyle(words).fontSize) } : null; };
  const card = view.querySelector("#trustpanel-graphic-section");
  const cs = card && shown(card) ? getComputedStyle(card) : null;
  const header = view.querySelector(".panel-header");
  return { state: p.state, view: view.id, w: Math.round(p.getBoundingClientRect().width), rows,
    toggle: inner("moz-toggle"), seeAll: inner("#trustpanel-blocker-see-all"),
    cardPad: cs ? [parseFloat(cs.paddingTop), parseFloat(cs.paddingInlineStart)] : null,
    header: header && shown(header) ? R(header) : null };`;

interface Size {
  w: number;
  h: number;
  font?: number;
}

export interface PanelSizes {
  state: string;
  view?: string;
  w?: number;
  rows?: (Size & { id: string; back: boolean })[];
  toggle?: Size | null;
  seeAll?: Size | null;
  cardPad?: number[] | null;
  header?: Size | null;
}

/** The sizes the panel keeps (RC19, Thomas: far too big in RC18). */
export const PANEL_MAX = {
  width: 360,
  row: 40,
  back: 36,
  pill: 26,
  toggle: 24,
  pad: 12,
  rowFont: 13,
  pillFont: 12,
};

/** What is too big in a view of the site panel (pure). */
export function panelSizeFaults(r: PanelSizes): string[] {
  const out: string[] = [];
  if (r.state !== "open") return [`the panel is ${r.state}`];
  if ((r.w ?? 0) > PANEL_MAX.width) {
    out.push(`the panel is ${r.w} px wide (${PANEL_MAX.width} at most)`);
  }
  for (const b of r.rows ?? []) {
    if (b.back) {
      if (b.h > PANEL_MAX.back || b.w > PANEL_MAX.back) {
        out.push(
          `the back button is ${b.w} x ${b.h} px (${PANEL_MAX.back} at most)`,
        );
      }
      continue;
    }
    if (b.h > PANEL_MAX.row) {
      out.push(`${b.id} is ${b.h} px tall (${PANEL_MAX.row} at most)`);
    }
    if ((b.font ?? 0) > PANEL_MAX.rowFont) {
      out.push(`${b.id} is in ${b.font} px type`);
    }
  }
  if (r.seeAll) {
    if (r.seeAll.h > PANEL_MAX.pill) {
      out.push(`"Show all" is ${r.seeAll.h} px tall (${PANEL_MAX.pill})`);
    }
    if ((r.seeAll.font ?? 0) > PANEL_MAX.pillFont) {
      out.push(`"Show all" is in ${r.seeAll.font} px type`);
    }
  }
  if (r.toggle && r.toggle.h > PANEL_MAX.toggle) {
    out.push(`the switch is ${r.toggle.h} px tall (${PANEL_MAX.toggle})`);
  }
  if (r.cardPad && Math.max(...r.cardPad) > PANEL_MAX.pad) {
    out.push(`the card is ${Math.max(...r.cardPad)} px inside`);
  }
  return out;
}

const LONG_HOST = "www.un-site-pour-le-panneau-rc19.test";
const TRACKER = "tracker.qa-trackers.test";

export async function checkRc19SitePanel(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "rc19-site-panel",
        what,
        JSON.stringify(got).slice(0, 3000),
        "visible bug",
        "hune/chrome/theme/topbar.css",
      ),
    );
  let port = 0;
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    (req: Request): Response => {
      const u = new URL(req.url);
      if (u.hostname === TRACKER) {
        return new Response("/* tracker */", {
          headers: { "content-type": "text/javascript" },
        });
      }
      return new Response(
        `<!doctype html><title>Panneau</title><p>Une page avec des traqueurs.</p>` +
          `<script src="http://${TRACKER}:${port}/a.js"></script>` +
          `<img src="http://${TRACKER}:${port}/b.gif"><iframe src="http://${TRACKER}:${port}/c"></iframe>`,
        { headers: { "content-type": "text/html" } },
      );
    },
  );
  port = server.addr.port;
  const real = realPointer() === null;
  const variants: [string, Record<string, string | number | boolean>][] = [
    ["night-fr", { "hune.theme.mode": "night", "intl.locale.requested": "fr" }],
    ["day-fr", { "hune.theme.mode": "day", "intl.locale.requested": "fr" }],
    ["night-en", {
      "hune.theme.mode": "night",
      "intl.locale.requested": "en-US",
    }],
    ["day-en", { "hune.theme.mode": "day", "intl.locale.requested": "en-US" }],
  ];
  try {
    for (const [tag, extra] of variants) {
      const s = await start(bin, {
        headed: real,
        prefs: {
          ...QUIET,
          ...extra,
          "network.dns.localDomains": `${LONG_HOST},${TRACKER}`,
          "urlclassifier.trackingTable.testEntries": TRACKER,
          "urlclassifier.trackingAnnotationTable.testEntries": TRACKER,
          "privacy.trackingprotection.enabled": true,
          "dom.security.https_only_mode": false,
        },
      });
      const { m } = s;
      try {
        await sleep(3500);
        await chrome(
          m,
          `gBrowser.selectedTab = gBrowser.addTrustedTab(arguments[0]); return true;`,
          [`http://${LONG_HOST}:${port}/`],
        );
        await poll(
          () =>
            chrome<boolean>(
              m,
              `return !gBrowser.selectedTab.hasAttribute("busy") && gBrowser.currentURI.spec !== "about:blank";`,
            ),
          Boolean,
          25,
        );
        await sleep(1500);
        if (real) await activate();
        await chrome(m, `gTrustPanelHandler.showPopup({}); return true;`);
        await poll(
          () => chrome<PanelSizes>(m, SIZES),
          (v) => v?.state === "open",
          15,
        );
        await sleep(1200);
        // Two trackers, as a page that loads two would show them (RC18).
        await chrome(
          m,
          `const sec = document.getElementById("trustpanel-blocker-section");
           if (!sec) return false;
           for (const e of [sec, ...sec.querySelectorAll("*")]) if (e.hidden) e.hidden = false;
           const card = sec.closest(".trustpanel-card-divided") ?? sec.parentElement;
           if (card?.hidden) card.hidden = false;
           const h = document.getElementById("trustpanel-blocker-section-header");
           if (h) document.l10n.setAttributes(h, h.getAttribute("data-l10n-id"), { count: 2 });
           return true;`,
        );
        await sleep(800);
        const main = await chrome<PanelSizes>(m, SIZES);
        const lines = await chrome<PanelMeasure>(m, PANEL);
        const faults = [...panelSizeFaults(main), ...sitePanelFaults(lines)];
        d[`${tag} main`] = { ...main, faults };
        if (faults.length) fail(`${tag} main: ${faults.join("; ")}`, main);
        if (real && lines.screen) {
          d[`${tag} main shot`] = await screenShot(
            lines.screen,
            `site-${tag}-main`,
          );
        }
        // The trackers' view (shot 85): its back button and its rows.
        const went = await chrome<boolean>(
          m,
          `const b = document.querySelector("#trustpanel-blocker-see-all");
           if (!b || !b.getClientRects().length) return false; b.click(); return true;`,
        );
        if (!went) {
          fail(`${tag}: "Show all" is not shown`, main);
          continue;
        }
        await poll(
          () => chrome<PanelSizes>(m, SIZES),
          (v) => v?.view === "trustpanel-blockerView",
          10,
        );
        await sleep(900);
        const sub = await chrome<PanelSizes>(m, SIZES);
        const subLines = await chrome<PanelMeasure>(m, PANEL);
        const subFaults = panelSizeFaults(sub);
        if (!(sub.rows ?? []).some((b) => b.back)) {
          subFaults.push("the trackers' view has no back button");
        }
        if (subLines.clipped?.length) subFaults.push("cut or outside");
        d[`${tag} trackers`] = { ...sub, faults: subFaults };
        if (subFaults.length) {
          fail(`${tag} trackers: ${subFaults.join("; ")}`, sub);
        }
        if (real && subLines.screen) {
          d[`${tag} trackers shot`] = await screenShot(
            subLines.screen,
            `site-${tag}-trackers`,
          );
        }
        await chrome(
          m,
          `PanelMultiView.hidePopup(document.getElementById("trustpanel-popup")); return true;`,
        );
        await sleep(400);
      } finally {
        await quit(s);
      }
    }
  } finally {
    await server.shutdown();
  }
}

// ------------------------------------------------------------ private icon

/** The private window's mark: its image, its size, where it is. */
const PRIVATE_MARK = `
  return (async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const w = OpenBrowserWindow({ private: true });
    for (let i = 0; i < 100; i++) {
      if (w.gBrowser && w.document.readyState === "complete" && w.delayedStartupPromise) break;
      await wait(200);
    }
    await w.delayedStartupPromise;
    await wait(2000);
    window.__rc19Private = w;
    const doc = w.document;
    const shown = (e) => { const b = e.getBoundingClientRect(); const s = w.getComputedStyle(e); return b.width > 1 && b.height > 1 && s.visibility === "visible" && s.display !== "none"; };
    const marks = [...doc.querySelectorAll(".private-browsing-indicator-icon, #private-browsing-indicator-with-label image")].filter(shown).map((e) => {
      const b = e.getBoundingClientRect();
      return { id: e.id || e.className, image: w.getComputedStyle(e).listStyleImage, w: b.width, h: b.height, l: b.left, t: b.top };
    });
    let png = "";
    if (marks.length) {
      const k = marks[0];
      const c = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
      const pad = 24, s = 6;
      c.width = (k.w + pad * 2) * s; c.height = (k.h + pad * 2) * s;
      const g = c.getContext("2d");
      g.scale(s, s);
      g.drawWindow(w, k.l - pad, k.t - pad, k.w + pad * 2, k.h + pad * 2, "rgb(0,0,0)");
      png = c.toDataURL("image/png");
    }
    return { mode: doc.documentElement.getAttribute("privatebrowsingmode"), title: doc.title, marks, png };
  })();`;

export interface PrivateMark {
  mode: string | null;
  marks: { id: string; image: string; w: number; h: number }[];
}

/** What is wrong with the private window's mark (pure). */
export function privateMarkFaults(r: PrivateMark): string[] {
  const out: string[] = [];
  if (r.mode !== "temporary") return [`not a private window (${r.mode})`];
  if (!r.marks.length) return ["no private mark is shown"];
  for (const k of r.marks) {
    if (!/chrome:\/\/hune\//.test(k.image) || /privatebrowsing/.test(k.image)) {
      out.push(`${k.id} draws ${k.image}, not Hune's private mark`);
    }
    if (k.w < 12 || k.w > 20 || k.h < 12 || k.h > 20) {
      out.push(`${k.id} is ${k.w} x ${k.h} px`);
    }
  }
  return out;
}

/**
 * The icons Windows holds for every window of Hune (WM_GETICON), each
 * against Hune's private icon at 32 px: their mean difference per channel
 * (0 the same). Saves each as a shot.
 */
async function windowIcons(): Promise<
  { title: string; kind: string; diff: number; shot: string }[]
> {
  const dir = path.join(OUT, "shots");
  Deno.mkdirSync(dir, { recursive: true });
  const ps = path.join(dir, `rc19-window-icons.ps1`);
  const q = (s: string) => s.replace(/'/g, "''");
  Deno.writeTextFileSync(
    ps,
    `Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class HuneQa19W {
  public delegate bool P(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(P f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll", EntryPoint = "GetClassLongPtrW")] public static extern IntPtr GetClassLongPtr(IntPtr h, int i);
  public static List<IntPtr> Windows(HashSet<uint> pids) {
    var o = new List<IntPtr>();
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (pids.Contains(p) && IsWindowVisible(h)) o.Add(h); return true; }, IntPtr.Zero);
    return o;
  }
  public static string Title(IntPtr h) { var s = new StringBuilder(512); GetWindowText(h, s, 512); return s.ToString(); }
}
'@
$pids = New-Object 'System.Collections.Generic.HashSet[uint32]'
Get-Process hune -ErrorAction SilentlyContinue | ForEach-Object { [void]$pids.Add([uint32]$_.Id) }
function Draw($icon) { $b = New-Object System.Drawing.Bitmap 32, 32; $g = [System.Drawing.Graphics]::FromImage($b); $g.DrawIcon($icon, (New-Object System.Drawing.Rectangle 0, 0, 32, 32)); $g.Dispose(); return $b }
$ref = New-Object System.Drawing.Bitmap 32, 32
$rg = [System.Drawing.Graphics]::FromImage($ref); $rg.DrawImage([System.Drawing.Image]::FromFile('${
      q(PRIVATE_PNG)
    }'), (New-Object System.Drawing.Rectangle 0, 0, 32, 32)); $rg.Dispose()
$out = @(); $i = 0
foreach ($h in [HuneQa19W]::Windows($pids)) {
  $t = [HuneQa19W]::Title($h)
  if (-not $t) { continue }
  foreach ($k in @(@('big', 1), @('small', 0))) {
    $ih = [HuneQa19W]::SendMessage($h, 0x7F, [IntPtr]$k[1], [IntPtr]::Zero)
    if ($ih -eq [IntPtr]::Zero) { $ih = [HuneQa19W]::GetClassLongPtr($h, $(if ($k[0] -eq 'big') { -14 } else { -34 })) }
    if ($ih -eq [IntPtr]::Zero) { continue }
    $b = Draw ([System.Drawing.Icon]::FromHandle($ih))
    $name = "rc19-window-icon-$i-$($k[0]).png"
    $b.Save((Join-Path '${
      q(dir)
    }' $name), [System.Drawing.Imaging.ImageFormat]::Png)
    $sum = 0
    for ($y = 0; $y -lt 32; $y++) { for ($x = 0; $x -lt 32; $x++) { $p = $b.GetPixel($x, $y); $r = $ref.GetPixel($x, $y); $sum += [Math]::Abs($p.R - $r.R) + [Math]::Abs($p.G - $r.G) + [Math]::Abs($p.B - $r.B) + [Math]::Abs($p.A - $r.A) } }
    $out += [pscustomobject]@{ title = $t; kind = $k[0]; diff = [Math]::Round($sum / 4096, 1); shot = $name }
  }
  $i++
}
ConvertTo-Json -Compress -InputObject @($out)
`,
  );
  const o = await new Deno.Command("powershell", {
    args: [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      ps,
    ],
    stdout: "piped",
    stderr: "piped",
  }).output();
  const text = new TextDecoder().decode(o.stdout).trim();
  if (!o.success || !text) {
    throw new Error(new TextDecoder().decode(o.stderr).slice(0, 600));
  }
  return JSON.parse(text);
}

/** Mean difference per channel under which two icons are the same one. */
export const SAME_ICON = 24;

export async function checkRc19PrivateIcon(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "rc19-private-icon",
        what,
        JSON.stringify(got).slice(0, 3000),
        "visible bug",
        "hune/package.ts",
      ),
    );
  const ico = parseIco(Deno.readFileSync(PRIVATE_ICO));
  const exe = path.join(bin, "hune.exe");
  try {
    const groups = readIconGroups(Deno.readFileSync(exe));
    const g = groups.get(PRIVATE_ICON_GROUP);
    d.exe = {
      groups: [...groups.keys()],
      private: g?.images.map((i) => `${i.w}x${i.h}`) ?? null,
      same: g ? sameImages(g.images, ico) : false,
    };
    if (!g || !sameImages(g.images, ico)) {
      bad(
        `hune.exe's icon group ${PRIVATE_ICON_GROUP} (a private window's icon) is not Hune's private icon`,
        d.exe,
      );
    }
  } catch (e) {
    d.exe = `not read: ${e instanceof Error ? e.message : e}`;
    if (Deno.build.os === "windows") bad("hune.exe not read", d.exe);
  }
  const real = realPointer() === null;
  const s = await start(bin, { headed: real, prefs: QUIET });
  const { m } = s;
  try {
    await sleep(3000);
    const r = await chrome<PrivateMark & { png: string; title: string }>(
      m,
      PRIVATE_MARK,
    );
    const faults = privateMarkFaults(r);
    d.mark = { ...r, png: r.png ? "rc19-private-mark.png" : "", faults };
    if (r.png) {
      Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
      Deno.writeFileSync(
        path.join(OUT, "shots", "rc19-private-mark.png"),
        Uint8Array.from(atob(r.png.split(",")[1]), (c) => c.charCodeAt(0)),
      );
    }
    if (faults.length) bad(`the private mark: ${faults.join("; ")}`, d.mark);
    if (real) {
      await sleep(1000);
      const icons = await windowIcons();
      d.windows = icons;
      const best = Math.min(
        ...icons.filter((i) => i.kind === "big").map((i) => i.diff),
      );
      if (!(best <= SAME_ICON)) {
        bad(
          `no window of Hune shows Hune's private icon (closest ${best}, ${SAME_ICON} at most)`,
          icons,
        );
      }
    } else d.windows = "the window icons are read on the CI runner only";
    await chrome(
      m,
      `window.__rc19Private?.close(); return true;`,
    );
  } finally {
    await quit(s);
  }
}
