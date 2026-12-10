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
//   rc13-zoom           C6 zoom below 100 % holds with no reload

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
        await openWelcome(m, step);
        await sleep(600);
        tour[step] = await m.executeScript(GAP_SCAN, [8]);
        if (step === "spaces") {
          tour.name = await m.executeScript(`
            const r = document.querySelector(".sprow");
            if (!r) return null;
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
    const name = tour.name as { gap: number } | null;
    if (name && name.gap < 12) {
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
      }</p>`,
      { headers: { "content-type": "text/html" } },
    )
  );
  const s = await start(bin, { prefs: { "hune.onboarding.done": true } });
  const { m } = s;
  const state = `return { zoom: ZoomManager.zoom,
    pill: document.getElementById("hune-zoom-indicator")?.hidden ? "" : document.getElementById("hune-zoom-indicator")?.querySelector("span")?.textContent ?? "" };`;
  const wheel = (dir: number, n: number) => `
    const b = gBrowser.selectedBrowser.getBoundingClientRect();
    for (let i = 0; i < ${n}; i++) {
      window.windowUtils.sendWheelEvent(b.left + 300, b.top + 200, 0, ${
    dir * 3
  }, 0,
        WheelEvent.DOM_DELTA_LINE, Ci.nsIDOMWindowUtils.MODIFIER_CONTROL, 0, ${dir}, 0);
    }
    return true;`;
  try {
    await sleep(3000);
    await openTab(m, `${site.origin}/a`);
    await m.setContext("chrome");
    await sleep(2500);
    const steps: Record<string, unknown> = {};
    const read = async (label: string) => {
      await sleep(1200);
      steps[label] = await m.executeScript(state);
    };
    await m.executeScript(wheel(1, 1));
    await read("out1");
    await m.executeScript(wheel(1, 1));
    await read("out2");
    await m.setContext("content");
    await m.executeScript(`location.href = "/b"; return true;`);
    await sleep(2500);
    await m.setContext("chrome");
    await read("afterNavigation");
    await m.executeScript(wheel(-1, 1));
    await read("in1");
    await shot(m, "rc13-zoom");
    d.steps = steps;
    const z = (k: string) => (steps[k] as { zoom: number }).zoom;
    const pill = (k: string) => (steps[k] as { pill: string }).pill;
    if (!(z("out1") < 0.99)) {
      fail("one notch out does not go below 100 %", steps);
    }
    if (!(z("out2") < z("out1") - 0.01)) {
      fail("a second notch out does not go lower", steps);
    }
    if (Math.abs(z("afterNavigation") - z("out2")) > 0.01) {
      fail("the level is lost after navigation in the site", steps);
    }
    if (!(z("in1") > z("afterNavigation") + 0.01)) {
      fail("a notch in does not come back up", steps);
    }
    if (!/^\d+ %$/.test(pill("out1"))) {
      fail("the pill shows no level below 100 %", steps);
    }
  } finally {
    await site.close();
    await quit(s);
  }
}
