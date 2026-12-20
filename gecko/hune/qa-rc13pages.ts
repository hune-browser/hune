// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts, RC13 section C (pages and dialogs):
//   rc13-import-icons   C1 the icon pass is the last row of the import list
//   rc13-field-gaps     C2 a field and the control beside it are 8 px apart
//                       or more (tour, settings, space editor), and the
//                       name field keeps 12 px from its badge
//   rc13-space-editor   C3 gradient stops are round, picked from the circles
//                       board, with the live preview below
//   rc13-settings-search C4 results replace the content, no section selected,
//                       literal matches only, highlighted, nothing sticky
//   rc13-history-menu   C5 the history panel: no rule above the first line,
//                       recent pages with icons, footer visible while the
//                       list scrolls
//   rc13-zoom           C6 zoom below 100 % holds with no reload, by tenths
//                       (RC15), 100 % a stop both ways; Escape reaches the
//                       page unless the wheel zoomed it out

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
  serve,
  unplant,
} from "./qa-onboarding.ts";

type M = Session["m"];

async function shot(m: M, name: string): Promise<void> {
  Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
  await Deno.writeFile(
    path.join(OUT, "shots", `${name}.png`),
    await m.takeScreenshot({ full: false }),
  );
}

/**
 * Content script: pairs of a field and a control side by side (same row,
 * neither inside the other) closer than `min` px. Returns their names and gap.
 */
export const GAP_SCAN = `
  const min = arguments[0] ?? 8;
  const fields = [...document.querySelectorAll(
    "input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=hidden]), textarea, .spname, .hui-select")];
  const controls = [...document.querySelectorAll("button, input:not([type=hidden]), select, textarea, .spname, .hui-select, .spbadge")];
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e);
    return r.width > 4 && r.height > 4 && s.visibility !== "hidden" && s.display !== "none" && s.opacity !== "0"; };
  const name = (e) => e.localName + (e.id ? "#" + e.id : "") + (e.className && typeof e.className === "string" ? "." + e.className.trim().split(/\\s+/).join(".") : "");
  const bad = [];
  for (const a of fields) {
    if (!vis(a)) continue;
    const ra = a.getBoundingClientRect();
    for (const b of controls) {
      if (b === a || !vis(b) || a.contains(b) || b.contains(a)) continue;
      const rb = b.getBoundingClientRect();
      const overlapY = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (overlapY < Math.min(ra.height, rb.height) * 0.5) continue;
      const gap = Math.max(rb.left - ra.right, ra.left - rb.right);
      if (gap < min && gap > -2) bad.push({ a: name(a), b: name(b), gap: Math.round(gap * 10) / 10 });
    }
  }
  return bad;
`;

export async function checkRc13ImportIcons(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "rc13-import-icons",
        what,
        JSON.stringify(got),
        "visible bug",
        "hune/chrome/pages/import.js",
      ),
    );
  const sites = Array.from({ length: 6 }, () => iconSite(1500));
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
      history: 0,
      cookies: 0,
    });
    await openWelcome(m, "import");
    await poll(
      () =>
        m.executeScript(
          "return document.querySelectorAll('.what .srow').length;",
        ),
      (n: number) => n > 0,
      30,
    );
    await m.executeScript(`
      for (const i of document.querySelectorAll(".what input.check")) if (!["bookmarks", "icons"].includes(i.value) && i.checked) i.click();
      window.__q = { running: null, nextDisabled: [] };
      const box = document.querySelector(".what .imp-icons");
      new MutationObserver(() => {
        if (box.dataset.running === "true") {
          const bar = box.querySelector(".imp-bar");
          const r = box.getBoundingClientRect();
          const rows = [...document.querySelectorAll(".what .srow")];
          window.__q.running = {
            label: box.querySelector(".t")?.textContent ?? "",
            count: box.querySelector(".imp-count")?.textContent ?? "",
            spin: bar ? getComputedStyle(bar, "::before").animationName : "",
            lastRow: rows.at(-1)?.getBoundingClientRect().bottom <= r.top + 1,
            sameHeight: Math.abs(r.height - rows.at(-1).getBoundingClientRect().height) < 8,
            next: document.getElementById("next").disabled,
            back: document.getElementById("back")?.disabled ?? false,
          };
        }
      }).observe(box, { subtree: true, childList: true, attributes: true, characterData: true });
      document.getElementById("next").click();
    `);
    await poll(
      () =>
        m.executeScript(
          `return document.querySelector(".what .imp-icons")?.dataset.running === "true";`,
        ),
      Boolean,
      30,
    );
    await sleep(300);
    await shot(m, "rc13-import-icons-running");
    const done = await poll(
      () =>
        m.executeScript(
          `const b = document.querySelector(".what .imp-icons");
           if (!b || b.dataset.phase !== "done" || b.dataset.running !== "false") return null;
           const bar = b.querySelector(".imp-bar");
           const cs = getComputedStyle(bar);
           const tick = getComputedStyle(bar, "::before");
           return { count: b.querySelector(".imp-count").textContent, bg: cs.backgroundColor,
             tick: tick.content, inList: !!b.closest(".what"), q: window.__q };`,
        ),
      Boolean,
      60,
    ) as {
      count: string;
      bg: string;
      tick: string;
      inList: boolean;
      q: {
        running: {
          label: string;
          count: string;
          spin: string;
          lastRow: boolean;
          sameHeight: boolean;
          next: boolean;
          back: boolean;
        } | null;
      };
    } | null;
    d.icons = done;
    await shot(m, "rc13-import-icons");
    if (!done) {
      fail("the icon pass never reached its done state", null);
      return;
    }
    const r = done.q.running;
    if (!done.inList) fail("the icon pass is not a row of the list", done);
    if (!r) fail("the running state was never observed", done);
    else {
      if (!r.label || !r.lastRow || !r.sameHeight) {
        fail("the icon row is not a row under the others", r);
      }
      if (!/^\d+ \/ \d+$/.test(r.count) && r.count !== "") {
        fail("the running count is not 'done / total'", r);
      }
      if (r.spin === "none" || !r.spin) fail("no spinner while it runs", r);
      if (r.next || r.back) {
        fail("Back or Continue is disabled while it runs", r);
      }
    }
    if (!/^\d+ \/ \d+$/.test(done.count)) {
      fail("the end count is not 'found / total'", done);
    }
    if (done.tick === "none" || done.bg === "rgba(0, 0, 0, 0)") {
      fail("no check mark when it is done", done);
    }
  } finally {
    for (const x of sites) await x.close();
    await unplant(s, base);
    await quit(s);
  }
}

export async function checkRc13FieldGaps(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown, where: string) =>
    f.push(
      finding(
        "rc13-field-gaps",
        what,
        JSON.stringify(got),
        "visible bug",
        where,
      ),
    );
  const s = await start(bin, {
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "hune.onboarding.done": true,
    },
  });
  const { m } = s;
  try {
    await sleep(3000);
    // The tour: every step.
    const steps = [
      "theme",
      "language",
      "import",
      "extensions",
      "search",
      "adblock",
      "spaces",
    ];
    const tour: Record<string, unknown> = {};
    for (const step of steps) {
      try {
        // The Spaces step is a first launch's only (#170: run again from
        // Settings, the tour hides it): the page is opened as a first
        // launch for it, then the profile is marked done again.
        if (step === "spaces") {
          await m.setContext("chrome");
          await m.executeScript(
            'Services.prefs.setBoolPref("hune.onboarding.done", false); return true;',
          );
        }
        await openWelcome(m, step);
        await sleep(600);
        if (step === "spaces") {
          await m.setContext("chrome");
          await m.executeScript(
            'Services.prefs.setBoolPref("hune.onboarding.done", true); return true;',
          );
          await m.setContext("content");
        }
        tour[step] = await m.executeScript(GAP_SCAN, [8]);
        if (step === "spaces") {
          tour.name = await m.executeScript(`
            const r = document.querySelector('.step[data-step="spaces"]:not([hidden]) .sprow');
            if (!r) return { shown: false };
            const n = r.querySelector(".spname").getBoundingClientRect();
            const b = r.querySelector(".spbadge").getBoundingClientRect();
            return { gap: Math.round(Math.abs(n.left - b.right)) };`);
          await shot(m, "rc13-tour-spaces");
        }
      } catch (e) {
        tour[step] = `skipped: ${e instanceof Error ? e.message : e}`;
      }
    }
    d.tour = tour;
    for (const [step, bad] of Object.entries(tour)) {
      if (Array.isArray(bad) && bad.length) {
        fail(
          `tour '${step}': a field is under 8 px from the control beside it`,
          bad,
          "hune/chrome/pages/welcome.css",
        );
      }
    }
    const name = tour.name as { gap?: number; shown?: boolean } | null;
    if (name?.shown === false) {
      fail(
        "the tour's Spaces step is not shown on a first launch",
        name,
        "hune/chrome/pages/welcome.js",
      );
    } else if (name && (name.gap ?? 0) < 12) {
      fail(
        "the space name field is under 12 px from its badge",
        name,
        "hune/chrome/pages/welcome.css",
      );
    }
    // Settings: every section.
    await openTab(m, "about:settings");
    await poll(
      () =>
        m.executeScript("return document.querySelectorAll('#toc a').length;"),
      (n: number) => n > 3,
      30,
    );
    const ids = await m.executeScript(
      "return [...document.querySelectorAll('#toc a')].map((a) => a.dataset.section);",
    ) as string[];
    const settings: Record<string, unknown> = {};
    for (const id of ids) {
      await m.executeScript(
        `document.querySelector('#toc a[data-section="${id}"]').click();`,
      );
      await sleep(500);
      settings[id] = await m.executeScript(GAP_SCAN, [8]);
    }
    d.settings = settings;
    for (const [id, bad] of Object.entries(settings)) {
      if (Array.isArray(bad) && bad.length) {
        fail(
          `settings '${id}': a field is under 8 px from the control beside it`,
          bad,
          "hune/chrome/pages/settings.css",
        );
      }
    }
  } finally {
    try {
      await m.setContext("chrome");
      await m.executeScript(
        'Services.prefs.setBoolPref("hune.onboarding.done", true); return true;',
      );
    } catch (_) { /* the browser is closing anyway */ }
    await quit(s);
  }
}

export async function checkRc13SpaceEditor(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "rc13-space-editor",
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
        const menu = document.getElementById("hune-spaces-menu");
        const shown = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
        document.querySelector("#hune-spaces .hune-spaces-name")?.click();
        await Promise.race([shown, wait(3000)]);
        document.getElementById("hune-spaces-edit")?.doCommand();
        menu.hidePopup();
        await wait(500);
        const c = document.querySelector("#hune-space-card:not(.closing) .hsc-card");
        if (!c) return { error: "no card" };
        const r = (e) => e.getBoundingClientRect();
        const gaps = { headToName: Math.round(r(c.querySelector(".hsc-name")).top - r(c.querySelector(".hsc-head")).bottom) };
        c.querySelector('.hsc-seg [data-key="gradient"]').click();
        await wait(150);
        const stops = [...c.querySelectorAll(".hsc-stop:not([hidden])")];
        const round = stops.map((b) => { const q = r(b); return Math.abs(q.width - q.height) < 1 && getComputedStyle(b).borderRadius.includes("50%"); });
        const board = [...c.querySelectorAll(".hsc-colors .hsc-color")].filter((b) => r(b).width > 0);
        const preview = c.querySelector(".hsc-preview");
        const before = getComputedStyle(preview).getPropertyValue("--pv-g2");
        stops[1]?.click();
        await wait(100);
        const label = c.querySelectorAll(".hsc-label")[3]?.textContent;
        const pick = board.find((b) => b.getAttribute("aria-checked") !== "true");
        pick?.click();
        await wait(150);
        const after = getComputedStyle(preview).getPropertyValue("--pv-g2");
        const out = { gaps, stops: stops.length, round, board: board.length,
          previewBelowBoard: r(preview).top >= r(c.querySelector(".hsc-colors")).bottom,
          angle: !!c.querySelector(".hsc-dial") && r(c.querySelector(".hsc-dial")).width > 0,
          previewChanged: before !== after, before, after, label };
        return out;
      })();`) as Record<string, unknown>;
      d[mode] = out;
      await shot(m, `rc13-space-editor-${mode}`);
      if (out.error) {
        fail("the space editor did not open", out);
      } else {
        const r = out.round as boolean[];
        if ((out.stops as number) < 2 || r.some((x) => !x)) {
          fail(`${mode}: gradient stops are not round chips`, out);
        }
        if ((out.board as number) < 6) {
          fail(`${mode}: no circle board for the stop`, out);
        }
        if (!out.previewBelowBoard) {
          fail(`${mode}: the live preview is not below the board`, out);
        }
        if (!out.angle) fail(`${mode}: the angle control is gone`, out);
        if (!out.previewChanged) {
          fail(
            `${mode}: picking a circle for stop 2 does not change the preview`,
            out,
          );
        }
        if ((out.gaps as { headToName: number }).headToName < 12) {
          fail(
            `${mode}: the name field is under 12 px from the badge row`,
            out.gaps,
          );
        }
      }
      await m.executeScript(
        `document.querySelector("#hune-space-card .hsc-cancel")?.click(); return true;`,
      );
      await sleep(400);
    }
  } finally {
    await quit(s);
  }
}

export async function checkRc13SettingsSearch(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "rc13-settings-search",
        what,
        JSON.stringify(got),
        "visible bug",
        "hune/chrome/pages/settings.js",
      ),
    );
  const s = await start(bin, { prefs: { "hune.onboarding.done": true } });
  const { m } = s;
  try {
    await sleep(3000);
    await openTab(m, "about:settings#appearance");
    await poll(
      () =>
        m.executeScript("return document.querySelectorAll('#toc a').length;"),
      (n: number) => n > 3,
      30,
    );
    const type = (q: string) => `type(${JSON.stringify(q)});`;
    const out = await m.executeScript(`
      const type = (q) => { const i = document.getElementById("filter"); i.value = q; i.dispatchEvent(new Event("input", { bubbles: true })); };
      ${type("com")}
      const fold = (s) => s.normalize("NFD").replace(/\\p{M}/gu, "").toLowerCase();
      const hits = [...document.querySelectorAll("#results .hit")];
      const r = {
        sectionsHidden: document.getElementById("sections").hidden,
        resultsShown: !document.getElementById("results").hidden,
        selected: document.querySelectorAll("#toc a[aria-current]").length,
        count: hits.length,
        marks: document.querySelectorAll("#results mark").length,
        stray: hits.filter((h) => !fold(h.querySelector(".t").textContent + " " + (h.querySelector(".d").textContent.split(" \\u00b7 ").slice(1).join(" "))).includes("com")).map((h) => h.textContent),
        sticky: [...document.querySelectorAll("#results, #results *")].filter((e) => ["sticky", "fixed"].includes(getComputedStyle(e).position)).length,
      };
      ${type("COM")}
      r.sameUpper = document.querySelectorAll("#results .hit").length === r.count;
      ${type("zzzzqq")}
      r.nothing = !document.getElementById("nothing").hidden;
      ${type("com")}
      return r;`) as Record<string, unknown>;
    d.search = out;
    await m.executeScript("window.scrollTo(0, 400); return true;");
    await sleep(300);
    const scrolled = await m.executeScript(`
      const nav = document.querySelector(".set-nav").getBoundingClientRect();
      const first = document.querySelector("#results .hit")?.getBoundingClientRect();
      return { first: first && { top: Math.round(first.top), left: Math.round(first.left) }, navRight: Math.round(nav.right), scrollY: Math.round(scrollY),
        overlapsNav: !!first && first.left < nav.right - 1 };`) as Record<
      string,
      unknown
    >;
    d.scrolled = scrolled;
    await shot(m, "rc13-settings-search");
    await m.executeScript(`
      document.getElementById("filter").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); return true;`);
    await sleep(300);
    const back = await m.executeScript(`
      return { sectionsShown: !document.getElementById("sections").hidden, resultsHidden: document.getElementById("results").hidden,
        current: document.querySelectorAll("#toc a[aria-current]").length, value: document.getElementById("filter").value };`) as Record<
      string,
      unknown
    >;
    d.back = back;
    if (!out.sectionsHidden || !out.resultsShown) {
      fail("results do not replace the content", out);
    }
    if (out.selected) {
      fail("the nav keeps a section selected during a search", out);
    }
    if (!(out.count as number)) fail("no result for 'com'", out);
    if ((out.stray as unknown[]).length) {
      fail("results that do not contain the query", out.stray);
    }
    if (!(out.marks as number)) {
      fail("the matching text is not highlighted", out);
    }
    if (out.sticky) fail("a result sticks while scrolling", out);
    if (!out.sameUpper) fail("the search is case sensitive", out);
    if (!out.nothing) fail("no 'nothing matches' line", out);
    if (scrolled.overlapsNav) fail("results overlap the nav", scrolled);
    if (
      !back.sectionsShown || !back.resultsHidden || back.current !== 1 ||
      back.value
    ) {
      fail("Escape does not return to the section", back);
    }
  } finally {
    await quit(s);
  }
}

export async function checkRc13HistoryMenu(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "rc13-history-menu",
        what,
        JSON.stringify(got),
        "visible bug",
        "browser-features/chrome/common/hune-theme/appmenu.ts",
      ),
    );
  const s = await start(bin, { prefs: { "hune.onboarding.done": true } });
  const { m } = s;
  try {
    await sleep(3500);
    await m.setContext("chrome");
    const out = await m.executeScript(`return (async () => {
      const wait = (t) => new Promise((r) => setTimeout(r, t));
      const now = Date.now();
      await PlacesUtils.history.insertMany(Array.from({ length: 24 }, (_, i) => ({
        url: "https://example.org/qa-page-" + i, title: "QA page " + i + " with a title long enough to be cut by the panel width, number " + i,
        visits: [{ date: new Date(now - i * 60000) }] })));
      await PanelUI.show();
      await wait(600);
      document.getElementById("hune-appmenu-history").doCommand();
      await wait(900);
      const view = document.getElementById("hune-appmenu-historyView");
      const body = view.querySelector(".panel-subview-body");
      const r = (e) => e.getBoundingClientRect();
      const list = view.querySelector(".hune-appmenu-recent");
      const rows = [...view.querySelectorAll(".hune-appmenu-recent .hune-appmenu-page")];
      const footer = view.querySelector(".hune-appmenu-footer");
      list.scrollTop = list.scrollHeight;
      await wait(200);
      const first = body.children[1];
      const out = {
        firstAfterBack: first?.localName,
        rows: rows.length,
        icons: rows.filter((b) => (b.getAttribute("image") ?? "").startsWith("page-icon:")).length,
        tooltips: rows.filter((b) => (b.getAttribute("tooltiptext") ?? "").includes("https://")).length,
        scrolls: list.scrollHeight > list.clientHeight + 4,
        footerLabel: footer?.querySelector("toolbarbutton")?.getAttribute("label"),
        footerVisible: !!footer && r(footer).bottom <= r(view).bottom + 1 && r(footer).top >= r(list).bottom - 1,
        oneLine: rows.every((b) => r(b).height < 40),
        iconWidth: rows[0] ? parseFloat(getComputedStyle(rows[0].querySelector(".toolbarbutton-icon")).width) : 0,
      };
      PanelUI.hide();
      return out;
    })();`) as Record<string, unknown>;
    d.history = out;
    if (out.firstAfterBack === "toolbarseparator") {
      fail("a rule sits above the first line of the history panel", out);
    }
    if ((out.rows as number) < 10) {
      fail("fewer than 10 recent pages listed", out);
    }
    if (out.icons !== out.rows) fail("recent pages without a favicon", out);
    if (!out.tooltips) fail("no tooltip with the address", out);
    if (!out.scrolls) fail("the recent list does not scroll", out);
    if (!out.footerVisible) {
      fail("the footer is not visible under the list", out);
    }
    if (!out.oneLine) fail("a recent page takes more than one line", out);
  } finally {
    await quit(s);
  }
}

/** One read of the zoom: the window's level, the page's visual scale, the pill. */
export interface ZoomRead {
  zoom: number;
  scale: number;
  pill: string;
  /** The browsing context's own level, unrounded (ZoomManager keeps two decimals). */
  bc?: number;
  child?: unknown;
}

/**
 * What is wrong with a zoom read against what Hune's zoom should show:
 * `zoom` the window's level (exactly, a tenth below 100 %: within 0.005
 * as ZoomManager reads it, within 0.0005 as the page holds it) and `scale`
 * the visual one (within 0.02), and the pill: the product as "N %", or
 * nothing at 100 %.
 */
export function zoomReadFaults(
  read: ZoomRead,
  want: { zoom: number; scale: number },
): string[] {
  const out: string[] = [];
  if (Math.abs(read.zoom - want.zoom) > 0.005) {
    out.push(`window zoom ${read.zoom}, want ${want.zoom}`);
  }
  if (read.bc !== undefined && Math.abs(read.bc - want.zoom) > 0.0005) {
    out.push(`the page holds ${read.bc}, not ${want.zoom}`);
  }
  if (Math.abs(read.scale - want.scale) > 0.02) {
    out.push(`visual scale ${read.scale}, want ${want.scale}`);
  }
  const total = want.zoom * want.scale;
  const pill = Math.abs(total - 1) < 0.005
    ? ""
    : `${Math.round(total * 100)} %`;
  if (read.pill !== pill) out.push(`pill "${read.pill}", want "${pill}"`);
  return out;
}

/**
 * RC15: below 100 % Ctrl+wheel goes by tenths, both ways, a touchpad's
 * small deltas adding up to whole tenths; 100 % is a stop between the
 * window's zoom and the visual one, crossed three times each way, with
 * quick, merged and slow notches; the pill shows the step; the level is
 * kept in the site; Escape, Ctrl+0 and the pill go back to 100 %.
 */
export async function checkRc13Zoom(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "rc13-zoom",
        what,
        JSON.stringify(got),
        "visible bug",
        "hune/chrome/actors/HuneZoomChild.sys.mjs",
      ),
    );
  const site = serve((req) =>
    new Response(
      `<body style='margin:0;height:3000px'><p>page ${
        new URL(req.url).pathname
      }</p><script>addEventListener("keydown", (e) => {
        if (e.key === "Escape") document.body.dataset.esc = "1";
      });</script>`,
      { headers: { "content-type": "text/html" } },
    )
  );
  const s = await start(bin, { prefs: { "hune.onboarding.done": true } });
  const { m } = s;
  const state = `return { zoom: ZoomManager.zoom,
    pill: document.getElementById("hune-zoom-indicator")?.hidden ? "" : document.getElementById("hune-zoom-indicator")?.querySelector("span")?.textContent ?? "" };`;
  // The real gesture: wheel events with Ctrl through the window, as a
  // mouse notch (3 lines) or a touchpad (small pixel steps) sends them;
  // `gap` ms between events, or none (Gecko may merge them).
  const wheel = (dir: number, n: number, pixels = 0, gap = 0) =>
    m.executeScript(
      `const [dir, n, pixels, gap] = arguments;
      const b = gBrowser.selectedBrowser.getBoundingClientRect();
      return (async () => {
        for (let i = 0; i < n; i++) {
          window.windowUtils.sendWheelEvent(b.left + 300, b.top + 200, 0,
            pixels ? dir * pixels : dir * 3, 0,
            pixels ? WheelEvent.DOM_DELTA_PIXEL : WheelEvent.DOM_DELTA_LINE,
            Ci.nsIDOMWindowUtils.MODIFIER_CONTROL, 0, pixels ? 0 : dir, 0);
          if (gap) await new Promise((r) => setTimeout(r, gap));
        }
        return true;
      })();`,
      [dir, n, pixels, gap],
    );
  const key = (k: string, code: string, vk: string, ctrl = false) =>
    m.executeScript(
      `const [k, code, vk, ctrl] = arguments;
      window.focus();
      gBrowser.selectedBrowser.focus();
      const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
      if (!tip.beginInputTransactionForTests(window)) return false;
      const mk = (a, c, v) => new KeyboardEvent("", { key: a, code: c, keyCode: KeyboardEvent["DOM_VK_" + v] });
      const c = mk("Control", "ControlLeft", "CONTROL");
      if (ctrl) tip.keydown(c);
      const e = mk(k, code, vk);
      tip.keydown(e); tip.keyup(e);
      if (ctrl) tip.keyup(c);
      return true;`,
      [k, code, vk, ctrl],
    );
  try {
    await sleep(3000);
    await openTab(m, `${site.origin}/a`);
    await m.setContext("chrome");
    await sleep(2500);
    const steps: Record<string, ZoomRead> = {};
    const wants: Record<string, { zoom: number; scale: number }> = {};
    const read = async (label: string, zoom: number, scale = 1) => {
      await sleep(1200);
      const chrome = await m.executeScript(state) as {
        zoom: number;
        pill: string;
      };
      await m.setContext("content");
      const vs = await m.executeScript(
        `return window.visualViewport.scale;`,
      ) as number;
      await m.setContext("chrome");
      // What the page's side of the zoom holds, for a failure's report.
      const page = await m.executeScript(`
        const b = gBrowser.selectedBrowser;
        return (async () => {
          try {
            return { bc: b.browsingContext.fullZoom,
              child: await b.browsingContext.currentWindowGlobal.getActor("HuneZoom").sendQuery("HuneZoom:State") };
          } catch (e) { return { bc: undefined, child: String(e) }; }
        })();`) as { bc?: number; child: unknown };
      steps[label] = { ...chrome, scale: vs, ...page };
      wants[label] = { zoom, scale };
    };
    // Down from 100 %, a notch at a time: 90, 80 ... 30 %, and no lower.
    const ladder = [0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.3];
    for (const [i, z] of ladder.entries()) {
      await wheel(1, 1);
      await read(`down${i + 1}`, z);
    }
    // Back up: 40 ... 100 %, then the next notch is the visual zoom.
    for (const [i, z] of [0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].entries()) {
      await wheel(-1, 1);
      await read(`up${i + 1}`, z);
    }
    await wheel(-1, 1);
    await read("pinch0", 1, 1.25);
    await shot(m, "rc13-zoom");
    // Across 100 % three times each way: three notches out stop at 100 %
    // (the visual zoom down to 1, the rest held), the next one rests and
    // goes to 90 %; three in stop at 100 %, the next one pinches. Quick
    // notches (maybe merged), slow ones (a hand's pace), quick again.
    for (const [c, gap] of [0, 90, 0].entries()) {
      await wheel(1, 3, 0, gap);
      await read(`c${c + 1}-stopOut`, 1);
      await wheel(1, 1);
      await read(`c${c + 1}-below`, 0.9);
      await wheel(-1, 3, 0, gap);
      await read(`c${c + 1}-stopIn`, 1);
      await wheel(-1, 1);
      await read(`c${c + 1}-pinch`, 1, 1.25);
    }
    await wheel(1, 1);
    await read("padStart", 1);
    // A touchpad: 7 x 8 px is one notch's worth (50 px), 13 x 8 px two.
    await wheel(1, 7, 8);
    await read("padOut1", 0.9);
    await wheel(1, 13, 8);
    await read("padOut2", 0.7);
    await wheel(-1, 13, 8);
    await read("padIn", 0.9);
    // Kept in the site, on the next page.
    await m.setContext("content");
    await m.executeScript(`location.href = "/b"; return true;`);
    await sleep(2500);
    await m.setContext("chrome");
    await read("afterNavigation", 0.9);
    // The site's remembered level was not set by the wheel on this page:
    // Escape goes to the page and leaves the level as it is.
    await key("Escape", "Escape", "ESCAPE");
    await read("afterEscape", 0.9);
    await m.setContext("content");
    const pageEscape = await m.executeScript(
      `return document.body.dataset.esc === "1";`,
    );
    await m.setContext("chrome");
    // A zoom out the wheel set on this page: Escape leaves it.
    await wheel(1, 1);
    await read("wheeled", 0.8);
    await key("Escape", "Escape", "ESCAPE");
    await read("escapeWheeled", 1);
    // Ctrl+0 and a click on the pill: back to 100 %.
    await wheel(1, 2);
    await read("beforeCtrl0", 0.8);
    await key("0", "Digit0", "0", true);
    await read("afterCtrl0", 1);
    await wheel(1, 1);
    await read("beforePill", 0.9);
    await m.executeScript(
      `document.getElementById("hune-zoom-indicator").click(); return true;`,
    );
    await read("afterPill", 1);
    d.steps = steps;
    for (const [label, want] of Object.entries(wants)) {
      const faults = zoomReadFaults(steps[label], want);
      if (faults.length) {
        fail(`${label}: ${faults.join("; ")}`, { [label]: steps[label] });
      }
    }
    if (!pageEscape) {
      fail("Escape does not reach a page below 100 %", steps.afterEscape);
    }
  } finally {
    await site.close();
    await quit(s);
  }
}

/** The pan of an enlarged page: what is wrong with the reads, or nothing. */
export function panFaults(
  r: {
    scale: number;
    start: { left: number; top: number };
    dragged: { left: number; top: number };
    released: { left: number; top: number };
    clicked: { left: number; top: number };
    clicksBefore: number;
    clicksAfterDrag: number;
    clicksAfterClick: number;
  },
  dx: number,
  dy: number,
): string[] {
  const out: string[] = [];
  if (!(r.scale > 1.2)) out.push(`the page is not enlarged (${r.scale})`);
  const wantLeft = r.start.left - dx / r.scale;
  const wantTop = r.start.top - dy / r.scale;
  if (
    Math.abs(r.dragged.left - wantLeft) > 3 ||
    Math.abs(r.dragged.top - wantTop) > 3
  ) {
    out.push(
      `the drag moved the view to ${r.dragged.left},${r.dragged.top}, want ${wantLeft},${wantTop}`,
    );
  }
  if (
    Math.abs(r.released.left - r.dragged.left) > 0.5 ||
    Math.abs(r.released.top - r.dragged.top) > 0.5
  ) {
    out.push("the view still follows the pointer after the button is up");
  }
  if (r.clicksAfterDrag !== r.clicksBefore) {
    out.push("the drag clicked what lay under the press");
  }
  if (
    Math.abs(r.clicked.left - r.released.left) > 0.5 ||
    Math.abs(r.clicked.top - r.released.top) > 0.5
  ) {
    out.push("a click without movement panned the page");
  }
  if (r.clicksAfterClick !== r.clicksAfterDrag + 1) {
    out.push("a click without movement did not reach the page");
  }
  return out;
}

/** Holding the left button pans an enlarged page; a click stays a click. */
export async function checkZoomPan(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const site = serve(() =>
    new Response(
      `<body style='margin:0;width:4000px;height:4000px'><p>${
        "a long line of text to pan over. ".repeat(80)
      }</p><script>addEventListener("click", () => {
        document.body.dataset.clicks = String(Number(document.body.dataset.clicks ?? 0) + 1);
      });</script>`,
      { headers: { "content-type": "text/html" } },
    )
  );
  const s = await start(bin, { prefs: { "hune.onboarding.done": true } });
  const { m } = s;
  const dx = -120;
  const dy = -80;
  try {
    await sleep(3000);
    await openTab(m, `${site.origin}/`);
    await m.setContext("chrome");
    await sleep(2500);
    // Two notches in: the visual zoom, 156 %.
    await m.executeScript(`
      const b = gBrowser.selectedBrowser.getBoundingClientRect();
      for (let i = 0; i < 2; i++) {
        window.windowUtils.sendWheelEvent(b.left + 400, b.top + 300, 0, -3, 0,
          WheelEvent.DOM_DELTA_LINE, Ci.nsIDOMWindowUtils.MODIFIER_CONTROL, 0, -1, 0);
      }
      return true;`);
    await sleep(1500);
    const view = async () => {
      await m.setContext("content");
      const v = await m.executeScript(
        `const v = window.visualViewport; return { left: v.pageLeft, top: v.pageTop, scale: v.scale, clicks: Number(document.body.dataset.clicks ?? 0) };`,
      ) as { left: number; top: number; scale: number; clicks: number };
      await m.setContext("chrome");
      return v;
    };
    // The real path: mouse events through the window, button held.
    const mouse = (moves: Array<[string, number, number, number]>) =>
      m.executeScript(
        `const moves = arguments[0];
         const b = gBrowser.selectedBrowser.getBoundingClientRect();
         return (async () => {
           for (const [type, x, y, buttons] of moves) {
             // Firefox 161 dropped windowUtils.sendMouseEvent.
             window.synthesizeMouseEvent(type, b.left + x, b.top + y,
               { button: 0, buttons, clickCount: type === "mousemove" ? 0 : 1 },
               { toWindow: true, isAsyncEnabled: false });
             await new Promise((r) => setTimeout(r, 30));
           }
           return true;
         })();`,
        [moves],
      );
    const start0 = await view();
    const path: Array<[string, number, number, number]> = [
      ["mousemove", 400, 300, 0],
      ["mousedown", 400, 300, 1],
    ];
    for (let i = 1; i <= 6; i++) {
      path.push(["mousemove", 400 + dx * i / 6, 300 + dy * i / 6, 1]);
    }
    path.push(["mouseup", 400 + dx, 300 + dy, 0]);
    await mouse(path);
    await sleep(500);
    const dragged = await view();
    // After the release, moving the pointer moves nothing.
    await mouse([["mousemove", 200, 150, 0], ["mousemove", 100, 100, 0]]);
    await sleep(500);
    const released = await view();
    // A click without movement: a click, no pan.
    await mouse([["mousedown", 300, 250, 1], ["mouseup", 300, 250, 0]]);
    await sleep(500);
    const clicked = await view();
    const reads = {
      scale: start0.scale,
      start: start0,
      dragged,
      released,
      clicked,
      clicksBefore: start0.clicks,
      clicksAfterDrag: released.clicks,
      clicksAfterClick: clicked.clicks,
    };
    d.reads = reads;
    for (const what of panFaults(reads, dx, dy)) {
      f.push(
        finding(
          "zoom-pan",
          what,
          JSON.stringify(reads),
          "visible bug",
          "hune/chrome/actors/HuneZoomChild.sys.mjs",
        ),
      );
    }
  } finally {
    await site.close();
    await quit(s);
  }
}
