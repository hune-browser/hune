// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: Thomas's hand test of the RC13 installer, pages
// (RC14). Each check measures what he saw.
//   rc14-import-icons    P1 the welcome tour's import list: the Icons row is
//                        a row of the list before the import, its box ticked
//                        (greyed and unticked without the bookmarks), waits
//                        with the others within 1 s of the import's start,
//                        then spins with its count and Cancel once the
//                        bookmarks are in, and asks the sites; unticked, or
//                        with no bookmarks, no site is asked; the count, the
//                        history select and the buttons sit flush with the
//                        row's end before, during and after the import, the
//                        status mark sits in the checkbox's place, and
//                        showing a mark moves nothing (LTR, RTL)
//   rc14-space-wheel     P2 the space editor's gradient: a round colour wheel
//                        with one round dot per colour inside it; a drag of a
//                        dot recolours that colour, the preview's pixels and
//                        the stored gradient; arrows move the focused dot;
//                        add and remove; no overflow in RTL or narrow; day
//                        and night
//   rc14-settings-column P3 settings search: results, "No setting matches" and
//                        a section share one column (left edge, width, top)
//                        for queries of 1, 3 and 7 letters and one with a
//                        single result, and the nav does not move (LTR, RTL,
//                        narrow window)

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import {
  type Finding,
  finding,
  openTab,
  OUT,
  poll,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";
import {
  FIREFOX,
  iconSite,
  openWelcome,
  plant,
  unplant,
} from "./qa-onboarding.ts";

type M = Session["m"];

async function shot(m: M, name: string): Promise<void> {
  try {
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await Deno.writeFile(
      path.join(OUT, "shots", `rc14-${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
  } catch { /* a screenshot is evidence, not the check */ }
}

// ------------------------------------------------------------------ P1

/** One row of the import list, as IMPORT_ROWS measures it. */
export interface ImportRow {
  kind: string;
  state: string;
  /** Room between the row's last control and the row's end (padding off). */
  gap: number | null;
  markShown: boolean;
  markX: number;
  slotX: number | null;
  label: number;
  edges: number[];
}

/**
 * Content script: every row of the import list. In RTL the row's end is
 * its left side. `edges` are the inline-end edges of the count, the select
 * and the buttons, for a before/after comparison.
 */
export const IMPORT_ROWS = `
  const rtl = getComputedStyle(document.documentElement).direction === "rtl";
  const first = document.querySelector(".what .srow input.check");
  const slot0 = first ? first.getBoundingClientRect() : null;
  return [...document.querySelectorAll(".what .srow, .what .imp-icons-row")].map((row) => {
    const r = row.getBoundingClientRect();
    const cs = getComputedStyle(row);
    const end = rtl ? r.left + parseFloat(cs.paddingLeft) : r.right - parseFloat(cs.paddingRight);
    const shown = (e) => { const s = getComputedStyle(e); const q = e.getBoundingClientRect();
      return !e.hidden && s.display !== "none" && s.visibility !== "hidden" && q.width > 0; };
    const items = [...row.children].filter((e) => e.localName !== "input" &&
      !e.classList.contains("main") && !e.classList.contains("imp-bar") &&
      getComputedStyle(e).position !== "absolute" && shown(e));
    const edges = items.map((e) => { const q = e.getBoundingClientRect(); return Math.round((rtl ? q.left : q.right) * 10) / 10; });
    const outer = edges.length ? (rtl ? Math.min(...edges) : Math.max(...edges)) : null;
    const mark = row.querySelector(".imp-bar");
    const m = mark.getBoundingClientRect();
    const box = row.querySelector("input.check");
    const slot = box ? box.getBoundingClientRect() : slot0;
    const main = row.querySelector(".main").getBoundingClientRect();
    return {
      kind: box?.value ?? "icons",
      state: row.dataset.state ?? row.dataset.phase ?? "",
      gap: outer === null ? null : Math.round((rtl ? outer - end : end - outer) * 10) / 10,
      markShown: getComputedStyle(mark).opacity !== "0",
      markX: Math.round(m.left + m.width / 2),
      slotX: slot ? Math.round(slot.left + slot.width / 2) : null,
      label: Math.round(rtl ? main.right : main.left),
      edges,
    };
  });
`;

/** Rows whose last control is not flush with the row's end (1 px of slack). */
export function notFlush(rows: ImportRow[]): ImportRow[] {
  return rows.filter((r) => r.gap !== null && Math.abs(r.gap) > 1);
}

/** Rows with a mark shown away from the checkbox's place (2 px of slack). */
export function markAway(rows: ImportRow[]): ImportRow[] {
  return rows.filter((r) =>
    r.markShown && (r.slotX === null || Math.abs(r.markX - r.slotX) > 2)
  );
}

/** The Icons row before the import, as ICON_ROW reads it. */
export interface IconRow {
  label: string;
  note: string;
  value: string | null;
  checked: boolean;
  disabled: boolean;
  boxShown: boolean;
  state: string;
  opacity: number;
  last: boolean;
  selected: string[];
}

/**
 * What is wrong with the Icons row before the import (RC14, Thomas's last
 * test): at first a row of the list, the last one, labelled, its box shown
 * and ticked, no mark, picked with the others; with the bookmarks unticked,
 * greyed, unticked and disabled; with them ticked again, ticked again.
 */
export function iconRowFaults(
  first: IconRow | null,
  noMarks: IconRow | null,
  marksBack: IconRow | null,
): string[] {
  if (!first) return ["no Icons row in the list before the import"];
  const out: string[] = [];
  if (!first.label || !first.note) {
    out.push("the Icons row has no label or no description");
  }
  if (first.value !== "icons" || !first.boxShown) {
    out.push("the Icons row has no box of its own");
  }
  if (!first.checked || first.disabled) {
    out.push("the Icons row is not ticked by default");
  }
  if (first.state) {
    out.push(`the Icons row shows a mark before the import (${first.state})`);
  }
  if (!first.last) {
    out.push(
      "the Icons row is not the list's last row (only the browser's capability note, the card's footer, may follow it)",
    );
  }
  if (!first.selected.includes("icons")) {
    out.push("the ticked Icons row is not picked with the others");
  }
  if (
    !noMarks || noMarks.checked || !noMarks.disabled || noMarks.opacity > 0.6
  ) {
    out.push("without the bookmarks the Icons row is not greyed and unticked");
  }
  if (noMarks?.selected.includes("icons")) {
    out.push("without the bookmarks the icons are still picked");
  }
  if (!marksBack || !marksBack.checked || marksBack.disabled) {
    out.push(
      "with the bookmarks ticked again the Icons row is not ticked again",
    );
  }
  return out;
}

export async function checkRc14ImportIcons(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "rc14-import-icons",
        what,
        JSON.stringify(got),
        "visible bug",
        "hune/chrome/pages/import.js",
      ),
    );
  // Slow sites: the pass outlasts the tour's pause after the import, so
  // Continue is judged while the icons still come.
  const sites = Array.from({ length: 6 }, () => iconSite(5000));
  const s = await start(bin, {
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "hune.test.allowLocalIcons": true,
    },
  });
  const { m } = s;
  let base: string | undefined;
  try {
    base = await plant(s, {
      browsers: [{ ...FIREFOX, logins: true }],
      origins: sites.map((x) => x.origin),
      bookmarks: 30,
      history: 20,
      cookies: 0,
    });
    await openWelcome(m, "import");
    // The list of the planted browser, whole: its bookmarks row and the
    // Icons row (the list is drawn again when the source changes).
    await poll(
      () =>
        m.executeScript(
          `return !!document.querySelector('.what input.check[value="bookmarks"]') && !!document.querySelector('.what .imp-icons-row');`,
        ),
      Boolean,
      30,
    );
    // The Icons row before the click (RC14, Thomas's last test): a row of
    // the list from the start, its box ticked, no mark; greyed and unticked
    // while the bookmarks are not brought, ticked again when they are.
    const ICON_ROW = `
      const row = document.querySelector(".what .imp-icons-row");
      const box = row?.querySelector("input.check");
      return row ? { label: row.querySelector(".t")?.textContent ?? "", note: row.querySelector(".d")?.textContent ?? "",
        value: box?.value ?? null, checked: !!box?.checked, disabled: !!box?.disabled, boxShown: !!box && getComputedStyle(box).visibility !== "hidden",
        state: row.dataset.state ?? "", opacity: Number(getComputedStyle(row).opacity),
        last: row === [...document.querySelectorAll(".what > :not(.imp-caps)")].at(-1) &&
          row.nextElementSibling?.classList.contains("imp-caps") !== false,
        selected: [...document.querySelectorAll(".what input.check:checked")].map((i) => i.value) } : null;`;
    const iconsAtFirst = await m.executeScript(ICON_ROW) as IconRow | null;
    const toggle = async (kind: string) => {
      await m.executeScript(
        `document.querySelector('.what input.check[value="${kind}"]').click(); return true;`,
      );
      await sleep(200);
      return await m.executeScript(ICON_ROW) as IconRow | null;
    };
    const noMarks = await toggle("bookmarks");
    await shot(m, "import-no-bookmarks");
    const marksBack = await toggle("bookmarks");
    d.iconRow = { first: iconsAtFirst, noMarks, marksBack };
    for (const fault of iconRowFaults(iconsAtFirst, noMarks, marksBack)) {
      fail(fault, d.iconRow);
    }
    // Bookmarks, history (its select) and the icons ticked, nothing else.
    await m.executeScript(`
      for (const i of document.querySelectorAll(".what input.check")) {
        const want = ["bookmarks", "history", "icons"].includes(i.value);
        if (i.checked !== want) i.click();
      }
      return true;`);
    await sleep(300);
    const before = await m.executeScript(IMPORT_ROWS) as ImportRow[];
    d.before = before;
    await shot(m, "import-before");
    // The import's start: the Icons row waiting with the others, and the
    // first look at every row once their marks show; its pass starts once
    // the bookmarks are in.
    await m.executeScript(`
      window.__q = { t0: performance.now(), icons: null, waiting: null, running: null, free: false };
      const what = document.querySelector(".what");
      const measure = () => { ${IMPORT_ROWS} };
      const look = () => {
        const row = what.querySelector(".imp-icons-row");
        // Continue works while the icons are fetched: enabled, or the tour
        // already went on.
        if (row?.dataset.running === "true" && (!document.getElementById("next").disabled ||
            document.querySelector(".step:not([hidden])")?.dataset.step !== "import")) window.__q.free = true;
        if (row?.dataset.state === "waiting" && !window.__q.icons) {
          window.__q.icons = { ms: Math.round(performance.now() - window.__q.t0),
            label: row.querySelector(".t")?.textContent ?? "", phase: row.dataset.phase ?? "",
            count: row.querySelector(".imp-count")?.textContent ?? "" };
        }
        if (!window.__q.waiting && what.querySelector(".srow[data-state='waiting']")) window.__q.waiting = measure();
        if (!window.__q.running && row?.dataset.state === "running") {
          const bar = row.querySelector(".imp-bar");
          window.__q.running = { rows: measure(), count: row.querySelector(".imp-count").textContent,
            spin: getComputedStyle(bar, "::before").animationName,
            cancel: !!row.querySelector("button:not([hidden])"),
            bookmarks: what.querySelector('.srow:has(input[value="bookmarks"])')?.dataset.state ?? "" };
        }
      };
      new MutationObserver(look).observe(what, { subtree: true, childList: true, attributes: true, characterData: true });
      new MutationObserver(look).observe(document.getElementById("next"), { attributes: true });
      for (const s of document.querySelectorAll(".step")) new MutationObserver(look).observe(s, { attributes: true, attributeFilter: ["hidden"] });
      document.getElementById("next").click();
      look();
      return true;`);
    await sleep(250);
    await shot(m, "import-waiting");
    await poll(
      () =>
        m.executeScript(
          `return document.querySelector(".what .imp-icons-row")?.dataset.running === "true";`,
        ),
      Boolean,
      60,
    );
    // The tour goes on by itself after the import: Back shows the list.
    const back = `
      if (document.querySelector(".step:not([hidden])")?.dataset.step !== "import") document.getElementById("back").click();
      return true;`;
    await poll(
      () =>
        m.executeScript(
          `return document.querySelector(".step:not([hidden])")?.dataset.step !== "import" || !document.getElementById("next").disabled;`,
        ),
      Boolean,
      30,
    );
    await m.executeScript(back);
    await sleep(300);
    await shot(m, "import-running");
    const q = await m.executeScript("return window.__q;") as {
      icons: { ms: number; label: string; phase: string; count: string } | null;
      waiting: ImportRow[] | null;
      running: {
        rows: ImportRow[];
        count: string;
        spin: string;
        cancel: boolean;
        bookmarks: string;
      } | null;
      free: boolean;
    };
    d.start = q;
    // The end: every row done, then each mark hidden for a read to show it
    // moved nothing.
    const done = await poll(
      () =>
        m.executeScript(
          `const b = document.querySelector(".what .imp-icons-row");
           return b && b.dataset.running === "false" && ["done", "skipped"].includes(b.dataset.phase) ? true : null;`,
        ),
      Boolean,
      90,
    );
    await m.executeScript(back);
    await sleep(400);
    await shot(m, "import-done");
    const end = await m.executeScript(`
      const measure = () => { ${IMPORT_ROWS} };
      const shown = measure();
      const rows = [...document.querySelectorAll(".what .srow, .what .imp-icons-row")];
      const kept = rows.map((r) => [r.dataset.state, r.dataset.phase]);
      for (const r of rows) { delete r.dataset.state; if (r.dataset.phase) r.dataset.phase = "idle"; }
      const hidden = measure();
      rows.forEach((r, i) => { if (kept[i][0] !== undefined) r.dataset.state = kept[i][0]; if (kept[i][1] !== undefined) r.dataset.phase = kept[i][1]; });
      document.documentElement.dir = "rtl";
      const rtl = measure();
      return { shown, hidden, rtl };`) as {
      shown: ImportRow[];
      hidden: ImportRow[];
      rtl: ImportRow[];
    };
    await sleep(200);
    await shot(m, "import-done-rtl");
    await m.executeScript(`document.documentElement.dir = ""; return true;`);
    d.end = { done, ...end };

    if (notFlush(before).length) {
      fail(
        "before the import a row's count or select is not flush right",
        notFlush(before),
      );
    }
    if (!q.icons) fail("the Icons row never waited with the others", q);
    else {
      if (q.icons.ms > 1000) {
        fail("the Icons row waited more than 1 s after the import's start", q);
      }
      if (!q.icons.label || q.icons.phase !== "waiting" || !q.icons.count) {
        fail("the Icons row does not wait with the others", q.icons);
      }
    }
    if (!q.waiting) fail("no row was seen waiting", q);
    else {
      if (notFlush(q.waiting).length) {
        fail("waiting: a row's controls are not flush right", q.waiting);
      }
      if (markAway(q.waiting).length) {
        fail("waiting: a mark is not in the checkbox's place", q.waiting);
      }
      const moved = q.waiting.filter((r) =>
        before.some((b) => b.kind === r.kind && Math.abs(b.label - r.label) > 1)
      );
      if (moved.length) fail("a row's label moved when its mark came", moved);
    }
    if (!q.running) fail("the icon pass was never seen running", q);
    else {
      const r = q.running;
      if (!/^\d+ \/ \d+$/.test(r.count)) {
        fail("the running icon count is not 'done / total'", r);
      }
      if (!r.spin || r.spin === "none") fail("no spinner on the Icons row", r);
      if (!r.cancel) fail("no Cancel while the icons are fetched", r);
      if (r.bookmarks !== "done") {
        fail("the icons are fetched before the bookmarks are in", r);
      }
      if (!q.free) fail("Continue does not work while the icons run", q);
      if (notFlush(r.rows).length) {
        fail("running: a row's controls are not flush right", r.rows);
      }
      if (markAway(r.rows).length) {
        fail("running: a mark is not in the checkbox's place", r.rows);
      }
    }
    if (!done) fail("the icon pass never ended", done);
    if (!end.shown.some((x) => x.edges.length)) {
      fail("the list was not on screen for the end reading", end.shown);
    }
    if (notFlush(end.shown).length || markAway(end.shown).length) {
      fail("done: controls not flush right or a mark away", end.shown);
    }
    const jumped = end.shown.filter((r, i) =>
      JSON.stringify(r.edges) !== JSON.stringify(end.hidden[i]?.edges)
    );
    if (jumped.length) {
      fail("showing the marks moves the counts or the select", {
        shown: end.shown,
        hidden: end.hidden,
      });
    }
    if (notFlush(end.rtl).length || markAway(end.rtl).length) {
      fail(
        "RTL: controls not flush with the row's end or a mark away",
        end.rtl,
      );
    }
    const asked = sites.reduce((n, x) => n + x.hits.length, 0);
    d.asked = asked;
    if (!asked) fail("ticked, the Icons row asked no site for its icon", asked);
  } finally {
    for (const x of sites) await x.close();
    await unplant(s, base);
    await quit(s);
  }
  // Unticked: the bookmarks come in and no site is asked for its icon.
  const off = await importOnce(bin, "icons-unticked", 30, false);
  d.unticked = off;
  if (off.hits) fail("unticked, the icons were fetched anyway", off);
  if (off.end.bookmarks !== "done") {
    fail("unticked: the bookmarks did not come in", off);
  }
  if (off.end.state || off.end.running === "true" || !off.end.off) {
    fail("unticked: the Icons row shows a mark or is not greyed", off);
  }
  // A browser with no bookmarks: the row ends with the others, nothing asked.
  const none = await importOnce(bin, "icons-no-bookmarks", 0, true);
  d.noBookmarks = none;
  if (none.hits) fail("no bookmarks: a site was asked for its icon", none);
  if (
    !["done", "skipped"].includes(none.end.state) ||
    none.end.running === "true" || !none.end.count
  ) {
    fail("no bookmarks: the Icons row does not end as the others", none);
  }
}

/** The Icons row and the bookmarks row once an import is over. */
const ICON_END = `
  const row = document.querySelector(".what .imp-icons-row");
  return { state: row?.dataset.state ?? "", running: row?.dataset.running ?? "",
    count: row?.querySelector(".imp-count")?.textContent ?? "", off: !!row?.classList.contains("off") || Number(getComputedStyle(row).opacity) < 0.6,
    bookmarks: document.querySelector('.what .srow:has(input[value="bookmarks"])')?.dataset.state ?? "",
    bookmarksCount: document.querySelector('.what .srow:has(input[value="bookmarks"]) .imp-count')?.textContent ?? "" };`;

/**
 * One import of the bookmarks from a planted Firefox with `bookmarks` of
 * them, the Icons row ticked or not; the row once it is over, and how many
 * requests the sites behind the bookmarks got.
 */
async function importOnce(
  bin: string,
  tag: string,
  bookmarks: number,
  icons: boolean,
): Promise<{
  end: {
    state: string;
    running: string;
    count: string;
    off: boolean;
    bookmarks: string;
    bookmarksCount: string;
  };
  hits: number;
}> {
  const sites = Array.from({ length: 3 }, () => iconSite(0));
  const s = await start(bin, {
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "hune.test.allowLocalIcons": true,
    },
  });
  const { m } = s;
  let base: string | undefined;
  try {
    base = await plant(s, {
      browsers: [FIREFOX],
      origins: sites.map((x) => x.origin),
      bookmarks,
      history: 0,
      cookies: 0,
    });
    await openWelcome(m, "import");
    await poll(
      () =>
        m.executeScript(
          `const [marks] = arguments; return !!document.querySelector('.what .imp-icons-row') && (!marks || !!document.querySelector('.what input.check[value="bookmarks"]'));`,
          [bookmarks > 0],
        ),
      Boolean,
      30,
    );
    await m.executeScript(
      `const [icons] = arguments;
       for (const i of document.querySelectorAll(".what input.check")) {
         const want = i.value === "bookmarks" || (icons && i.value === "icons");
         if (i.checked !== want) i.click();
       }
       document.getElementById("next").click();
       return true;`,
      [icons],
    );
    await poll(
      () =>
        m.executeScript(
          `return document.querySelector(".step:not([hidden])")?.dataset.step !== "import" || !document.getElementById("next").disabled;`,
        ),
      Boolean,
      60,
    );
    await m.executeScript(
      `if (document.querySelector(".step:not([hidden])")?.dataset.step !== "import") document.getElementById("back").click(); return true;`,
    );
    // Time for a pass that must not run, or has nothing to ask, to show.
    await sleep(4000);
    const end = await m.executeScript(ICON_END) as Awaited<
      ReturnType<typeof importOnce>
    >["end"];
    await shot(m, `import-${tag}`);
    return { end, hits: sites.reduce((n, x) => n + x.hits.length, 0) };
  } finally {
    for (const x of sites) await x.close();
    await unplant(s, base);
    await quit(s);
  }
}

// ------------------------------------------------------------------ P2

/** The wheel's own geometry, read in the chrome window. */
export const WHEEL_READ = `
  const c = document.querySelector("#hune-space-card:not(.closing) .hsc-card");
  const wheel = c.querySelector(".hsc-wheel");
  const w = wheel.getBoundingClientRect();
  const R = w.width / 2, cx = w.left + R, cy = w.top + R;
  const dots = [...c.querySelectorAll(".hsc-stop")].filter((b) => !b.hidden && b.getClientRects().length);
  return {
    wheel: { w: w.width, h: w.height, radius: getComputedStyle(wheel).borderRadius },
    dots: dots.map((b) => { const q = b.getBoundingClientRect(); const x = q.left + q.width / 2, y = q.top + q.height / 2;
      return { round: Math.abs(q.width - q.height) < 1 && getComputedStyle(b).borderRadius.includes("50%"),
        inside: Math.hypot(x - cx, y - cy) <= R + 0.5, x: Math.round(x), y: Math.round(y),
        colour: b.style.getPropertyValue("--swatch"), pressed: b.getAttribute("aria-pressed"), label: b.getAttribute("aria-label") }; }),
    overflow: c.querySelector(".hsc-stops").scrollWidth > c.querySelector(".hsc-stops").clientWidth + 1,
    cardOverflow: c.scrollWidth > c.clientWidth + 1,
    rowInside: c.querySelector(".hsc-stops").getBoundingClientRect().right <= c.getBoundingClientRect().right - 1 &&
      c.querySelector(".hsc-stops").getBoundingClientRect().left >= c.getBoundingClientRect().left + 1,
  };
`;

export async function checkRc14SpaceWheel(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "rc14-space-wheel",
        what,
        JSON.stringify(got),
        "visible bug",
        "browser-features/chrome/common/hune-spaces/dialog.ts",
      ),
    );
  const s = await start(bin, { prefs: { "hune.onboarding.done": true } });
  const { m } = s;
  try {
    await sleep(3500);
    await m.setContext("chrome");
    for (const mode of ["day", "night"]) {
      await m.executeScript(
        `Services.prefs.setStringPref("hune.theme.mode", "${mode}"); return true;`,
      );
      await sleep(600);
      const out = await m.executeScript(`return (async () => {
        const wait = (t) => new Promise((r) => setTimeout(r, t));
        const read = () => { ${WHEEL_READ} };
        const id = window.workspacesFuncs?.getSelectedWorkspaceID?.();
        window.dispatchEvent(new CustomEvent("hune-space-theme-open"));
        await wait(500);
        let c = document.querySelector("#hune-space-card:not(.closing) .hsc-card");
        if (!c) {
          const menu = document.getElementById("hune-spaces-menu");
          const shown = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
          document.querySelector("#hune-spaces .hune-spaces-name")?.click();
          await Promise.race([shown, wait(3000)]);
          document.getElementById("hune-spaces-edit")?.doCommand();
          menu.hidePopup();
          await wait(500);
          c = document.querySelector("#hune-space-card:not(.closing) .hsc-card");
        }
        if (!c) return { error: "no card" };
        c.querySelector('.hsc-seg [data-key="gradient"]').click();
        await wait(300);
        const r = (e) => e.getBoundingClientRect();
        const out = { id, first: read() };
        const preview = c.querySelector(".hsc-preview");
        const wheel = c.querySelector(".hsc-wheel");
        out.order = { previewBelow: r(preview).top >= r(c.querySelector(".hsc-stops")).bottom,
          swatchesBelow: r(c.querySelector(".hsc-colors")).top >= r(wheel).bottom,
          angle: r(c.querySelector(".hsc-dial")).width > 0,
          swatches: [...c.querySelectorAll(".hsc-colors .hsc-color")].filter((b) => r(b).width > 0).length };
        const pixels = () => {
          const q = r(preview);
          const cv = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
          cv.width = Math.floor(q.width); cv.height = Math.floor(q.height);
          const g = cv.getContext("2d");
          g.drawWindow(window, Math.ceil(q.left), Math.ceil(q.top), cv.width, cv.height, "rgb(255,0,255)");
          return g.getImageData(0, 0, cv.width, cv.height).data;
        };
        const before = pixels();
        // A drag of the second dot to the far side of the wheel.
        const dot = c.querySelectorAll(".hsc-stop")[1];
        const w = r(wheel), R = w.width / 2, cx = w.left + R, cy = w.top + R;
        const from = r(dot);
        const fx = from.left + from.width / 2, fy = from.top + from.height / 2;
        // The opposite hue near the rim (a strong change, even at night when
        // the frame's colours are dark), or the left of the rim when the dot
        // sits at the centre.
        const dist = Math.hypot(fx - cx, fy - cy);
        const far = dist > 0.15 * R;
        const tx = far ? cx - (fx - cx) / dist * 0.85 * R : cx - 0.85 * R, ty = far ? cy - (fy - cy) / dist * 0.85 * R : cy;
        let path = "synthesizeMouseEvent";
        const send = (type, x, y, buttons) =>
          window.synthesizeMouseEvent(type, x, y, { button: 0, buttons, clickCount: 1 }, { toWindow: true, isAsyncEnabled: false });
        try {
          send("mousedown", fx, fy, 1);
          for (let i = 1; i <= 6; i++) { send("mousemove", fx + (tx - fx) * i / 6, fy + (ty - fy) * i / 6, 1); await wait(16); }
          send("mouseup", tx, ty, 0);
        } catch (e) {
          path = "PointerEvent (" + (e?.message ?? e) + ")";
          const pe = (type, x, y, buttons) => new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0, buttons, pointerId: 1, isPrimary: true });
          dot.dispatchEvent(pe("pointerdown", fx, fy, 1));
          wheel.dispatchEvent(pe("pointermove", tx, ty, 1));
          wheel.dispatchEvent(pe("pointerup", tx, ty, 0));
        }
        await wait(400);
        const after = pixels();
        let changed = 0;
        for (let i = 0; i < before.length; i += 4) {
          if (Math.abs(before[i] - after[i]) + Math.abs(before[i + 1] - after[i + 1]) + Math.abs(before[i + 2] - after[i + 2]) > 12) changed++;
        }
        out.drag = { path, from: { x: Math.round(fx), y: Math.round(fy) }, to: { x: Math.round(tx), y: Math.round(ty) },
          changed, of: before.length / 4, after: read() };
        // The keyboard: the first dot focused, two steps right.
        const first = c.querySelectorAll(".hsc-stop")[0];
        first.focus();
        await wait(300);
        const mid = (e) => r(e).left + r(e).width / 2;
        const x0 = mid(first);
        for (let i = 0; i < 2; i++) first.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
        await wait(300);
        out.keys = { moved: Math.round(mid(first) - x0), pressed: first.getAttribute("aria-pressed") };
        // Add a colour, then remove it.
        c.querySelector(".hsc-stop-add").click();
        await wait(150);
        out.added = read().dots.length;
        c.querySelector(".hsc-stop-remove").click();
        await wait(150);
        out.removed = read().dots.length;
        // RTL and a narrow card.
        c.style.direction = "rtl";
        await wait(150);
        out.rtl = read();
        c.style.direction = "";
        c.style.width = "340px";
        await wait(150);
        out.narrow = read();
        c.style.width = "";
        await wait(150);
        out.kept = read().dots.map((x) => x.colour);
        c.requestSubmit();
        await wait(900);
        const looks = JSON.parse(Services.prefs.getStringPref("hune.spaces.looks", "{}"));
        out.stored = id ? looks[id]?.theme ?? null : null;
        return out;
      })();`) as Record<string, unknown>;
      d[mode] = out;
      if (out.error) {
        fail(`${mode}: the space editor did not open`, out);
        continue;
      }
      type Read = {
        wheel: { w: number; h: number; radius: string };
        dots: {
          round: boolean;
          inside: boolean;
          x: number;
          y: number;
          colour: string;
          pressed: string;
          label: string;
        }[];
        overflow: boolean;
        rowInside: boolean;
      };
      const first = out.first as Read;
      const drag = out.drag as {
        changed: number;
        of: number;
        after: Read;
        to: { x: number; y: number };
      };
      const order = out.order as Record<string, boolean | number>;
      if (
        Math.abs(first.wheel.w - first.wheel.h) > 0.5 ||
        !first.wheel.radius.includes("50%") || first.wheel.w < 120
      ) {
        fail(`${mode}: the colour wheel is not a round disc`, first.wheel);
      }
      if (
        first.dots.length !== 2 ||
        first.dots.some((x) => !x.round || !x.inside || !x.label)
      ) {
        fail(
          `${mode}: not one round labelled dot per colour inside the wheel`,
          first.dots,
        );
      }
      if (!order.previewBelow || !order.swatchesBelow || !order.angle) {
        fail(`${mode}: swatches, angle and preview not under the wheel`, order);
      }
      if ((order.swatches as number) < 6) {
        fail(`${mode}: the preset swatches are gone`, order);
      }
      const moved = drag.after.dots[1];
      if (
        !moved || moved.colour === first.dots[1]?.colour ||
        Math.hypot(moved.x - drag.to.x, moved.y - drag.to.y) > 8 ||
        !moved.inside
      ) {
        fail(`${mode}: dragging the second dot does not recolour it there`, {
          before: first.dots[1],
          after: moved,
          to: drag.to,
        });
      }
      if (drag.after.dots[0]?.colour !== first.dots[0]?.colour) {
        fail(`${mode}: the drag changed the other colour too`, drag.after.dots);
      }
      if (drag.changed < drag.of * 0.1) {
        fail(`${mode}: the preview's pixels do not follow the drag`, drag);
      }
      const keys = out.keys as { moved: number; pressed: string };
      if (keys.moved < 4 || keys.pressed !== "true") {
        fail(`${mode}: the arrow keys do not move the focused dot`, keys);
      }
      if (out.added !== 3 || out.removed !== 2) {
        fail(
          `${mode}: adding or removing a colour does not add or remove a dot`,
          {
            added: out.added,
            removed: out.removed,
          },
        );
      }
      for (const k of ["rtl", "narrow"]) {
        const x = out[k] as Read;
        if (x.overflow || !x.rowInside || x.dots.some((p) => !p.inside)) {
          fail(`${mode}: ${k}: the wheel overflows or a dot leaves it`, x);
        }
      }
      const stored = out.stored as Record<string, unknown> | null;
      const kept = out.kept as string[];
      if (
        !stored || stored.fill !== "gradient" ||
        String(stored.c2 ?? "").split("/")[0] !== kept[1]
      ) {
        fail(`${mode}: the dragged colour is not stored in the gradient`, {
          stored,
          kept,
        });
      }
      await shot(m, `space-wheel-${mode}`);
      // The saved card, opened again for the screenshot of the result.
      await m.executeScript(`return (async () => {
        window.dispatchEvent(new CustomEvent("hune-space-theme-open"));
        await new Promise((r) => setTimeout(r, 600));
        return true;
      })();`);
      await shot(m, `space-wheel-${mode}-saved`);
      await m.executeScript(
        `document.querySelector("#hune-space-card .hsc-cancel")?.click(); return true;`,
      );
      await sleep(400);
    }
  } finally {
    await quit(s);
  }
}

// ------------------------------------------------------------------ P3

/** Content script: the nav and the column, rounded to a tenth of a pixel. */
export const SETTINGS_READ = `
  const rect = (e) => { if (!e || e.hidden) return null; const q = e.getBoundingClientRect();
    if (!q.width) return null; const k = (v) => Math.round(v * 10) / 10;
    return { l: k(q.left), r: k(q.right), t: k(q.top + scrollY), w: k(q.width) }; };
  return {
    nav: { title: rect(document.querySelector(".set-nav .h")), field: rect(document.querySelector(".set-nav .field")),
      toc: rect(document.getElementById("toc")) },
    sections: rect(document.getElementById("sections")),
    section: rect([...document.querySelectorAll("#sections > section")].find((x) => !x.hidden && x.getClientRects().length)),
    results: rect(document.getElementById("results")),
    list: rect(document.querySelector("#results .list")),
    hit: rect(document.querySelector("#results .hit")),
    nothing: rect(document.getElementById("nothing")),
    hits: document.querySelectorAll("#results .hit").length,
    window: innerWidth,
  };
`;

interface Box {
  l: number;
  r: number;
  t: number;
  w: number;
}

/** Whether two boxes share their left and right edges (half a pixel of slack). */
export function sameColumn(a: Box | null, b: Box | null): boolean {
  return !!a && !!b && Math.abs(a.l - b.l) <= 0.5 && Math.abs(a.r - b.r) <= 0.5;
}

export async function checkRc14SettingsColumn(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "rc14-settings-column",
        what,
        JSON.stringify(got),
        "visible bug",
        "hune/chrome/pages/settings.css",
      ),
    );
  const s = await start(bin, { prefs: { "hune.onboarding.done": true } });
  const { m } = s;
  type Read = {
    nav: Record<string, Box | null>;
    sections: Box | null;
    section: Box | null;
    results: Box | null;
    list: Box | null;
    hit: Box | null;
    nothing: Box | null;
    hits: number;
    window: number;
  };
  const type = (q: string) =>
    m.executeScript(
      `const i = document.getElementById("filter"); i.value = arguments[0];
       i.dispatchEvent(new Event("input", { bubbles: true })); scrollTo(0, 0); return true;`,
      [q],
    );
  const read = async () => {
    await sleep(250);
    return await m.executeScript(SETTINGS_READ) as Read;
  };
  /** One pass: the section, then each query, compared with it. */
  const pass = async (tag: string) => {
    await type("");
    const base = await read();
    if (tag === "ltr") await shot(m, "settings-section");
    const single = await m.executeScript(`
      const fold = (s) => s.normalize("NFD").replace(/\\p{M}/gu, "").toLowerCase();
      const words = [...document.querySelectorAll("#sections .row[data-search] .main .t")]
        .flatMap((e) => fold(e.textContent).split(/[^\\p{L}]+/u)).filter((w) => w.length >= 6);
      const i = document.getElementById("filter");
      for (const w of [...new Set(words)]) {
        i.value = w; i.dispatchEvent(new Event("input", { bubbles: true }));
        if (document.querySelectorAll("#results .hit").length === 1) return w;
      }
      return "";`) as string;
    const queries = ["c", "com", "compact", single, "zzzzqq"].filter(Boolean);
    const out: Record<string, Read> = { section: base };
    for (const q of queries) {
      await type(q);
      out[q] = await read();
      if (tag === "ltr" && (q === "compact" || q === single)) {
        await shot(m, `settings-search-${q === single ? "single" : q}`);
      }
    }
    d[tag] = { single, ...out };
    if (!base.sections) {
      fail(`${tag}: no section shown`, base);
      return;
    }
    for (const q of queries) {
      const x = out[q];
      for (const [k, v] of Object.entries(base.nav)) {
        if (
          !sameColumn(v, x.nav[k]) ||
          Math.abs((v?.t ?? 0) - (x.nav[k]?.t ?? -9)) > 0.5
        ) {
          fail(`${tag} '${q}': the nav's ${k} moved`, {
            base: v,
            now: x.nav[k],
          });
        }
      }
      if (q === "zzzzqq") {
        if (!sameColumn(base.sections, x.nothing)) {
          fail(`${tag}: "No setting matches" is not in the section's column`, {
            sections: base.sections,
            nothing: x.nothing,
          });
        }
        continue;
      }
      if (!x.hits) fail(`${tag} '${q}': no result`, x);
      if (q === single && x.hits !== 1) {
        fail(`${tag} '${q}': not one result`, x);
      }
      for (const k of ["results", "list", "hit"] as const) {
        if (!sameColumn(base.sections, x[k])) {
          fail(`${tag} '${q}': the ${k} is not in the section's column`, {
            sections: base.sections,
            [k]: x[k],
          });
        }
      }
      if (Math.abs((x.results?.t ?? -99) - base.sections.t) > 0.5) {
        fail(`${tag} '${q}': the results do not start where the section does`, {
          sections: base.sections,
          results: x.results,
        });
      }
    }
    if (!sameColumn(base.sections, base.section)) {
      fail(`${tag}: the section does not fill its column`, base);
    }
  };
  try {
    await sleep(3000);
    await openTab(m, "about:settings#general");
    await poll(
      () =>
        m.executeScript("return document.querySelectorAll('#toc a').length;"),
      (n: number) => n > 3,
      30,
    );
    await pass("ltr");
    await m.executeScript(`document.documentElement.dir = "rtl"; return true;`);
    await pass("rtl");
    await type("compact");
    await sleep(200);
    await shot(m, "settings-search-rtl");
    await m.executeScript(`document.documentElement.dir = ""; return true;`);
    await m.setContext("chrome");
    await m.executeScript(`window.resizeTo(800, 900); return true;`);
    await sleep(800);
    await m.setContext("content");
    await pass("narrow");
    await type("compact");
    await sleep(200);
    await shot(m, "settings-search-narrow");
  } finally {
    await quit(s);
  }
}
