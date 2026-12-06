// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: checks `onboarding`, `bookmarks` and `migration`: first start and profile import.

import * as path from "@std/path";
import { existsSync } from "@std/fs";
import {
  type Finding,
  finding,
  openTab,
  poll,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";

export async function checkOnboarding(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  // 1. No language requested: the system's.
  let s = await start(bin, {
    prefs: { "browser.aboutwelcome.enabled": false },
  });
  let m = s.m;
  // The system's languages are the OS preferences' (Services.locale has no
  // systemLocales: the check read `undefined` and wanted English).
  const sys = await m.executeScript(
    `const os = Cc["@mozilla.org/intl/ospreferences;1"].getService(Ci.mozIOSPreferences);
     return { system: [...os.systemLocales], app: Services.locale.appLocaleAsBCP47, requested: [...Services.locale.requestedLocales] };`,
  );
  await openTab(m, "about:welcome");
  const selected = await poll(
    () =>
      m.executeScript(
        "return document.querySelector('#language [aria-checked=\"true\"]')?.dataset.lang || '';",
      ),
    (v: string) => Boolean(v),
  );
  d.system = { ...sys, welcomeLanguage: selected };
  const sysBase = String(sys.system?.[0] ?? "en").split("-")[0];
  const shipped = [
    "en",
    "fr",
    "es",
    "de",
    "it",
    "pt",
    "ru",
    "zh",
    "ja",
    "ko",
    "hi",
    "ar",
  ];
  const want = shipped.includes(sysBase) ? sysBase : "en";
  if (selected !== want) {
    f.push(finding(
      "onboarding",
      "welcome's language does not follow the system",
      `system ${
        sys.system?.join(",")
      }, welcome preselects "${selected}", want "${want}"`,
      "visible bug",
      "hune/chrome/pages/welcome.js:73",
    ));
  }

  // uBlock Origin is offered, not installed by policy: nothing before the
  // tour ends, the box ticked, DuckDuckGo marked as recommended; ending the
  // tour (Skip keeps the defaults) installs it from AMO, signed, allowed in
  // private windows.
  await m.setContext("chrome");
  const UBLOCK_STATE = `return (async () => {
    const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    const { ExtensionPermissions } = ChromeUtils.importESModule("resource://gre/modules/ExtensionPermissions.sys.mjs");
    const a = await AddonManager.getAddonByID("uBlock0@raymondhill.net");
    if (!a) return null;
    const p = await ExtensionPermissions.get(a.id);
    return { version: a.version, active: a.isActive, signed: a.signedState,
      privateWindows: p.permissions.includes("internal:privateBrowsingAllowed") };
  })();`;
  const before = await m.executeScript(UBLOCK_STATE);
  // A tab of its own on the step, then read it once the engines are listed
  // (the search service starts slowly on a new profile) and the box has
  // taken the state of the add-on.
  await openTab(m, "about:welcome?step=search");
  const READ_PRIVACY = `
    const chips = [...document.querySelectorAll("#engines .engine")];
    const box = document.getElementById("adblock");
    if (!chips.length) return { engines: [], adblockTicked: box?.checked ?? null, where: location.href };
    const name = (c) => c.querySelector(".name").firstChild.textContent;
    return { adblockTicked: box?.checked ?? null,
      recommended: chips.filter(c => c.querySelector(".recommended")).map(name),
      engines: chips.map(name) };
  `;
  const privacy = await poll<{
    engines?: string[];
    adblockTicked?: boolean | null;
    recommended?: string[];
    console?: string[];
  }>(
    () => m.executeScript(READ_PRIVACY),
    (v: { engines?: string[] } | null) => Boolean(v?.engines?.length),
    45,
  );
  if (!privacy?.engines?.length) {
    await m.setContext("chrome");
    privacy.console = await m.executeScript(
      `return Services.console.getMessageArray().filter(e => /HuneWelcome|HuneI18n/.test(e.message || "")).map(e => e.message).slice(-5);`,
    );
    await m.setContext("content");
  }
  d.adblock = { before, privacy };
  if (before) {
    f.push(finding(
      "onboarding",
      "uBlock Origin installed before the welcome tour's choice",
      JSON.stringify(before),
      "visible bug",
      "hune/policies/policies.json",
    ));
  }
  if (!privacy?.engines?.length) {
    f.push(finding(
      "onboarding",
      "welcome: the search step lists no engine",
      JSON.stringify(privacy),
      "visible bug",
      "hune/chrome/pages/welcome.js",
    ));
  }
  if (privacy?.adblockTicked !== true) {
    f.push(finding(
      "onboarding",
      "welcome: the ad blocker box is not ticked by default",
      JSON.stringify(privacy),
      "visible bug",
      "hune/chrome/pages/welcome.html",
    ));
  }
  if (JSON.stringify(privacy?.recommended) !== '["DuckDuckGo"]') {
    f.push(finding(
      "onboarding",
      "welcome: DuckDuckGo is not the one engine marked recommended",
      JSON.stringify(privacy),
      "cosmetic",
      "hune/chrome/pages/welcome.js",
    ));
  }
  // Every step skipped, then "Open Hune": the defaults apply.
  await m.executeScript(
    "for (let i = 0; i < 6; i++) document.getElementById('skip').click(); document.getElementById('next').click();",
  );
  await m.setContext("chrome");
  const after = await poll(
    () => m.executeScript(UBLOCK_STATE),
    (v: { active?: boolean; privateWindows?: boolean } | null) =>
      Boolean(v?.active && v.privateWindows),
    90,
  );
  d.adblock = { before, privacy, afterTour: after };
  if (!after?.active || !after.privateWindows) {
    f.push(finding(
      "onboarding",
      "uBlock Origin not installed, active and allowed in private windows after the tour",
      JSON.stringify(after),
      "blocks daily use",
      "hune/chrome/modules/HuneAdblock.sys.mjs",
    ));
  }
  await quit(s);

  // 2. Dutch requested (not shipped): pages fall back to English.
  s = await start(bin, {
    prefs: {
      "intl.locale.requested": "nl",
      "browser.aboutwelcome.enabled": false,
    },
  });
  m = s.m;
  const nlApp = await m.executeScript(
    "return Services.locale.appLocaleAsBCP47;",
  );
  await openTab(m, "about:newtab");
  const nlPage = await poll(
    () =>
      m.executeScript(
        "return document.readyState === 'complete' ? (globalThis.HuneI18n?.lang ?? document.documentElement.lang ?? '') : '';",
      ),
    (v: string) => Boolean(v),
  );
  d.dutch = { appLocale: nlApp, pageLanguage: nlPage };
  if (!String(nlPage).startsWith("en")) {
    f.push(finding(
      "onboarding",
      "Dutch requested: pages not in English",
      `page language "${nlPage}", app locale ${nlApp}`,
      "visible bug",
      "hune/chrome/pages/i18n.js:38",
    ));
  }
  await quit(s);

  // 3. First space named in the language (French).
  s = await start(bin, {
    prefs: {
      "intl.locale.requested": "fr",
      "browser.aboutwelcome.enabled": false,
    },
  });
  m = s.m;
  await m.setContext("chrome");
  const spaces = await poll(
    () =>
      m.executeScript(`
        const root = document.getElementById("hune-spaces");
        if (!root) return null;
        return { label: root.querySelector("label, .hune-spaces-label")?.textContent ?? root.textContent?.trim() ?? "",
          names: [...root.querySelectorAll("[aria-label]")].map(e => e.getAttribute("aria-label")) };
      `),
    (v: { label: string; names: string[] } | null) => Boolean(v?.label),
  );
  d.firstSpace = spaces;
  const name = String(spaces?.label ?? spaces?.names?.[0] ?? "");
  if (!name || /^(workspace|default workspace|space)\b/i.test(name)) {
    f.push(finding(
      "onboarding",
      "first space not named in French",
      `first space "${name}"`,
      "cosmetic",
      "browser-features/chrome/common/hune-spaces/index.ts:194",
    ));
  }
  await quit(s);
}

// ---------------------------------------------------------------------------
// v0.9 P1: the first launch tour and the importer (CA-10 to CA-16).
//
// Every browser here runs through `start` (launchHune, a temporary home);
// the other browsers' profiles are made by hand in a temporary AppData the
// session is pointed at, never read from a real profile.

/** One browser profile of the fixture: where it lives and what it holds. */
interface FixtureBrowser {
  /** Folder under AppData\Roaming (`Mozilla/Firefox`, `zen`...). */
  dir: string;
  profile: string;
  /** Without content: the tile only. */
  empty?: boolean;
}

interface Fixture {
  browsers: FixtureBrowser[];
  /** Web origins the bookmarks point at, in turn. */
  origins: string[];
  bookmarks: number;
  history: number;
  cookies: number;
}

const PLANT_PROFILES = `
  const [spec] = arguments;
  return (async () => {
    const base = PathUtils.join(PathUtils.tempDir, "hune-qa-appdata-" + Date.now());
    const roaming = PathUtils.join(base, "Roaming");
    const local = PathUtils.join(base, "Local");
    await IOUtils.makeDirectory(local, { createAncestors: true });
    for (const [key, dir] of [["AppData", roaming], ["LocalAppData", local]]) {
      const f = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      f.initWithPath(dir);
      try { Services.dirsvc.undefine(key); } catch (_) { /* not cached yet */ }
      Services.dirsvc.set(key, f);
    }
    // Sqlite.sys.mjs reads its caller from a stack the script sandbox does not
    // have: the storage service, with the same few calls.
    const Sqlite = { openConnection: async ({ path }) => {
      const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      file.initWithPath(path);
      const conn = Services.storage.openUnsharedDatabase(file);
      return {
        async execute(sql, params) {
          const st = conn.createStatement(sql);
          try {
            for (const [k, v] of Object.entries(params ?? {})) st.params[k] = v;
            st.execute();
          } finally { st.finalize(); }
        },
        async executeTransaction(fn) {
          conn.beginTransaction();
          try { await fn(); conn.commitTransaction(); }
          catch (e) { conn.rollbackTransaction(); throw e; }
        },
        async close() { conn.close(); },
      };
    } };
    const NL = String.fromCharCode(10);
    const now = Date.now();
    for (const b of spec.browsers) {
      const root = PathUtils.join(roaming, ...b.dir.split("/"));
      const dir = PathUtils.join(root, "Profiles", "qa.fixture");
      await IOUtils.makeDirectory(dir, { createAncestors: true });
      await IOUtils.writeUTF8(PathUtils.join(root, "profiles.ini"),
        ["[Profile0]", "Name=" + b.profile, "IsRelative=1", "Path=Profiles/qa.fixture", "Default=1", ""].join(NL));
      if (b.empty) {
        await IOUtils.write(PathUtils.join(dir, "places.sqlite"), new Uint8Array());
        continue;
      }
      const places = await Sqlite.openConnection({ path: PathUtils.join(dir, "places.sqlite") });
      await places.execute("CREATE TABLE moz_places (id INTEGER PRIMARY KEY, url TEXT, title TEXT)");
      await places.execute("CREATE TABLE moz_bookmarks (id INTEGER PRIMARY KEY, type INTEGER, fk INTEGER, parent INTEGER, position INTEGER, title TEXT, dateAdded INTEGER, guid TEXT)");
      await places.execute("CREATE TABLE moz_historyvisits (id INTEGER PRIMARY KEY, place_id INTEGER, visit_date INTEGER, visit_type INTEGER)");
      await places.executeTransaction(async () => {
        const roots = [[1, 0, "root________"], [2, 1, "menu________"], [3, 1, "toolbar_____"], [4, 1, "unfiled_____"]];
        for (const [id, parent, guid] of roots) {
          await places.execute("INSERT INTO moz_bookmarks VALUES (:id, 2, NULL, :parent, :id, :guid, :now, :guid)",
            { id, parent, guid, now: now * 1000 });
        }
        for (let i = 0; i < spec.bookmarks; i++) {
          await places.execute("INSERT INTO moz_places VALUES (:id, :url, :title)",
            { id: 10 + i, url: spec.origins[i % spec.origins.length] + "/page" + i, title: "Page " + i });
          await places.execute("INSERT INTO moz_bookmarks VALUES (:id, 1, :fk, 3, :pos, :title, :now, :guid)",
            { id: 10 + i, fk: 10 + i, pos: i, title: "Bookmark " + i, now: now * 1000, guid: "qa" + String(i).padStart(10, "0") });
        }
        for (let i = 0; i < spec.history; i++) {
          await places.execute("INSERT INTO moz_places VALUES (:id, :url, :title)",
            { id: 100000 + i, url: "https://history.example/h" + i, title: "History " + i });
          await places.execute("INSERT INTO moz_historyvisits VALUES (:id, :pid, :date, 1)",
            { id: 1 + i, pid: 100000 + i, date: (now - i * 60000) * 1000 });
        }
      });
      await places.close();
      const cookies = await Sqlite.openConnection({ path: PathUtils.join(dir, "cookies.sqlite") });
      await cookies.execute("CREATE TABLE moz_cookies (id INTEGER PRIMARY KEY, name TEXT, value TEXT, host TEXT, path TEXT, expiry INTEGER, isSecure INTEGER, isHttpOnly INTEGER, sameSite INTEGER, schemeMap INTEGER, originAttributes TEXT)");
      await cookies.executeTransaction(async () => {
        for (let i = 0; i < spec.cookies; i++) {
          await cookies.execute("INSERT INTO moz_cookies VALUES (:id, :name, 'x', '.qa-cookie.example', '/', :exp, 0, 0, 0, 2, '')",
            { id: 1 + i, name: "qa" + i, exp: now + 30 * 86400000 });
        }
      });
      await cookies.close();
    }
  })();
`;

/** A web server on a free local port, closed with the returned function. */
function serve(
  handler: (req: Request) => Response | Promise<Response>,
): { origin: string; close: () => Promise<void> } {
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen: () => {} },
    handler,
  );
  return {
    origin: `http://127.0.0.1:${server.addr.port}`,
    close: () => server.shutdown(),
  };
}

const PNG = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  ),
  (c) => c.charCodeAt(0),
);

/** A site that has an icon at /favicon.ico (after `delayMs`), or has none. */
function iconSite(delayMs = 0, hasIcon = true) {
  return serve(async (req) => {
    if (new URL(req.url).pathname !== "/favicon.ico" || !hasIcon) {
      return new Response("", { status: 404 });
    }
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    return new Response(PNG, { headers: { "content-type": "image/png" } });
  });
}

async function plant(s: Session, fixture: Fixture): Promise<void> {
  await s.m.setContext("chrome");
  await s.m.executeScript(PLANT_PROFILES, [fixture]);
}

const FIREFOX = { dir: "Mozilla/Firefox", profile: "Fixture" };
const FOUR_BROWSERS: FixtureBrowser[] = [
  FIREFOX,
  { dir: "librewolf", profile: "Fixture", empty: true },
  { dir: "zen", profile: "Fixture", empty: true },
  { dir: "Waterfox", profile: "Fixture", empty: true },
];

/** Opens the welcome tour on a step and waits for its script to have run. */
async function openWelcome(
  m: Parameters<typeof openTab>[0],
  step: string,
): Promise<void> {
  await openTab(m, `about:welcome?step=${step}`);
  await poll(
    () =>
      m.executeScript(
        "return document.readyState === 'complete' && !!document.getElementById('next') && !!document.querySelector('.step:not([hidden])');",
      ),
    Boolean,
    30,
  );
}

const MEASURE_STEP = `
  const s = document.querySelector(".step:not([hidden])");
  const c = s.querySelector(".content");
  return { step: s.dataset.step, scrollHeight: c.scrollHeight, clientHeight: c.clientHeight,
    fits: c.scrollHeight <= c.clientHeight + 1,
    tiles: document.querySelectorAll(".browsers .browser").length,
    window: innerWidth + "x" + innerHeight };
`;

/**
 * CA-10 and CA-11: no native select in the tour, a themed menu that opens
 * and closes, and every step fits its window with no scroll (the import
 * step with four sources, at 1440 x 900 and 1024 x 768).
 */
export async function checkOnboardingFit(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const site = iconSite();
  const s = await start(bin, {
    prefs: { "browser.aboutwelcome.enabled": false },
  });
  const { m } = s;
  try {
    await plant(s, {
      browsers: FOUR_BROWSERS,
      origins: [site.origin],
      bookmarks: 30,
      history: 100,
      cookies: 10,
    });
    const sizes: Array<[number, number]> = [[1440, 900], [1024, 768]];
    const report: Record<string, unknown[]> = {};
    for (const [w, h] of sizes) {
      await m.setContext("chrome");
      await m.send("WebDriver:SetWindowRect", { width: w, height: h });
      await openWelcome(m, "theme");
      const seen: Array<{ step: string; fits: boolean; tiles: number }> = [];
      for (let i = 0; i < 6; i++) {
        if (i === 2) {
          await poll(
            () =>
              m.executeScript(
                "return document.querySelectorAll('.browsers .browser').length || (document.querySelector('.imp-none') ? -1 : 0);",
              ),
            (n: number) => n !== 0,
            30,
          );
        }
        if (i === 3) {
          await poll(
            () =>
              m.executeScript(
                "return document.querySelectorAll('#engines .engine').length;",
              ),
            (n: number) => n > 0,
            30,
          );
        }
        if (i === 5) {
          await m.executeScript(
            "for (let n = 0; n < 4; n++) document.getElementById('space-add').click();",
          );
        }
        seen.push(await m.executeScript(MEASURE_STEP));
        if (i < 5) {
          await m.executeScript("document.getElementById('skip').click();");
        }
      }
      report[`${w}x${h}`] = seen;
      // The window size the page really had, for the report.
      const must = w === 1440
        ? seen
        : seen.filter((x) => ["import", "spaces"].includes(x.step));
      for (const x of must) {
        if (!x.fits && (x.step !== "import" || x.tiles <= 4)) {
          f.push(finding(
            "onboarding-fit",
            `the ${x.step} step scrolls at ${w}x${h}`,
            JSON.stringify(x),
            "visible bug",
            "hune/chrome/pages/welcome.css",
          ));
        }
      }
    }
    d.fit = report;

    // CA-10: no native select anywhere in the tour; the history choice is a
    // themed menu that opens, lists its options inside the window and closes.
    await m.setContext("chrome");
    await m.send("WebDriver:SetWindowRect", { width: 1440, height: 900 });
    await openWelcome(m, "import");
    await poll(
      () =>
        m.executeScript(
          "return document.querySelectorAll('.what .srow').length;",
        ),
      (n: number) => n > 0,
      30,
    );
    const menu = await m.executeScript(`
      const native = document.querySelectorAll("select").length;
      const button = document.querySelector(".history-days > .select");
      if (!button) return { native, button: false };
      button.click();
      const list = document.querySelector(".hui-list");
      const r = list?.getBoundingClientRect();
      const out = { native, button: true, open: !!list && !list.hidden,
        options: list ? list.querySelectorAll('[role=option]').length : 0,
        expanded: button.getAttribute("aria-expanded"),
        inside: !!r && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight };
      button.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      out.closed = !document.querySelector(".hui-list");
      return out;
    `);
    d.select = menu;
    if (menu.native !== 0) {
      f.push(finding(
        "onboarding-fit",
        "a native <select> is left in the welcome tour",
        JSON.stringify(menu),
        "visible bug",
        "hune/chrome/pages/import.js",
      ));
    }
    if (
      !menu.button || !menu.open || menu.options < 2 || !menu.inside ||
      !menu.closed
    ) {
      f.push(finding(
        "onboarding-fit",
        "the themed history menu does not open, fit the window and close",
        JSON.stringify(menu),
        "visible bug",
        "hune/chrome/pages/ui-select.js",
      ));
    }
  } finally {
    await quit(s);
    await site.close();
  }
}

/**
 * CA-12: an import shows its rows waiting, running, then done, with their
 * counts and a summary. The states are recorded as they change (a
 * MutationObserver on the rows), so a fast import is read as well as a
 * slow one.
 */
export async function checkImportProgress(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, {
    prefs: { "browser.aboutwelcome.enabled": false },
  });
  const { m } = s;
  try {
    await plant(s, {
      browsers: [FIREFOX],
      origins: ["http://127.0.0.1:9"],
      bookmarks: 300,
      history: 2500,
      cookies: 40,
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
      const log = [];
      const root = document.querySelector(".what");
      new MutationObserver((records) => {
        for (const r of records) {
          const row = r.target;
          log.push([row.querySelector("input")?.value, row.dataset.state ?? "", row.querySelector(".imp-count")?.textContent ?? ""]);
        }
        document.documentElement.dataset.qaLog = JSON.stringify(log);
      }).observe(root, { subtree: true, attributes: true, attributeFilter: ["data-state"] });
      document.getElementById("next").click();
    `);
    const done = await poll(
      () =>
        m.executeScript(
          "return document.querySelector('.imp-summary')?.textContent ?? '';",
        ),
      (t: string) => t.length > 0,
      90,
    );
    const log: Array<[string, string, string]> = JSON.parse(
      await m.executeScript(
        "return document.documentElement.dataset.qaLog ?? '[]';",
      ),
    );
    const final = await m.executeScript(`
      return [...document.querySelectorAll(".what .srow")].map((r) => ({
        kind: r.querySelector("input")?.value, state: r.dataset.state ?? "",
        count: r.querySelector(".imp-count")?.textContent ?? "",
        bar: getComputedStyle(r.querySelector(".imp-bar")).opacity }));
    `);
    d.summary = done;
    d.log = log;
    d.final = final;
    const order = ["waiting", "running", "done"];
    for (const kind of ["bookmarks", "history", "cookies"]) {
      const states = log.filter((e) => e[0] === kind).map((e) => e[1]);
      const seq = states.filter((st, i) => st !== states[i - 1]);
      const ok = order.every((st) => seq.includes(st)) &&
        seq.indexOf("waiting") < seq.indexOf("running") &&
        seq.indexOf("running") < seq.indexOf("done");
      if (!ok) {
        f.push(finding(
          "import-progress",
          `the ${kind} row does not go waiting, running, done`,
          JSON.stringify(seq),
          "visible bug",
          "hune/chrome/pages/import.js",
        ));
      }
    }
    for (
      const r of final as Array<
        { kind: string; state: string; count: string; bar: string }
      >
    ) {
      if (
        ["bookmarks", "history", "cookies"].includes(r.kind) &&
        (r.state !== "done" || !/\d/.test(r.count))
      ) {
        f.push(finding(
          "import-progress",
          `the ${r.kind} row ends as ${r.state} with count "${r.count}"`,
          JSON.stringify(r),
          "visible bug",
          "hune/chrome/pages/import.js",
        ));
      }
    }
    if (!/\d/.test(String(done))) {
      f.push(finding(
        "import-progress",
        "no summary with the items brought in",
        String(done),
        "visible bug",
        "hune/chrome/pages/import.js",
      ));
    }
  } finally {
    await quit(s);
  }
}

/**
 * CA-16: after an import, "Fetch icons" gives the imported bookmarks their
 * icons from local sites standing in for the web (two with an icon, one
 * without), and a cancelled run stops at once and stores nothing.
 */
export async function checkImportFavicons(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const sites = [iconSite(), iconSite(), iconSite(0, false)];
  const slow = [iconSite(30_000), iconSite(30_000)];
  const s = await start(bin, {
    prefs: { "browser.aboutwelcome.enabled": false },
  });
  const { m } = s;
  try {
    await plant(s, {
      browsers: [FIREFOX],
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
    // Only the bookmarks.
    await m.executeScript(`
      for (const i of document.querySelectorAll(".what input.check")) if (i.value !== "bookmarks" && i.checked) i.click();
      document.getElementById("next").click();
    `);
    await poll(
      () =>
        m.executeScript("return !!document.querySelector('.imp-icons .btn');"),
      Boolean,
      60,
    );
    // The offer is there and nothing was fetched before the click.
    const offered = await m.executeScript(
      "return document.querySelector('.imp-icons .imp-note')?.textContent ?? '';",
    );
    const before = await iconsOf(m, sites.map((x) => `${x.origin}/page0`));
    await m.setContext("content");
    await m.executeScript(
      "document.querySelector('.imp-icons .btn:not(.ghost)').click();",
    );
    const result = await poll<{ found: string; cancelled: string } | null>(
      () =>
        m.executeScript(
          "const b = document.querySelector('.imp-icons'); return b.dataset.found ? { found: b.dataset.found, cancelled: b.dataset.cancelled, status: b.querySelector('.imp-icons-status').textContent } : null;",
        ),
      Boolean,
      40,
    );
    const after = await iconsOf(
      m,
      sites.map((x) => `${x.origin}/page${sites.indexOf(x)}`),
    );
    d.icons = { offered, before, result, after };
    if (!offered) {
      f.push(finding(
        "import-favicons",
        "no 'Fetch icons' offer after an import",
        "empty",
        "visible bug",
        "hune/chrome/pages/import.js",
      ));
    }
    if (before.some(Boolean)) {
      f.push(finding(
        "import-favicons",
        "icons were fetched before the click",
        JSON.stringify(before),
        "visible bug",
        "hune/chrome/modules/HuneImportIcons.sys.mjs",
      ));
    }
    if (!result || result.found !== "2" || !after[0] || !after[1] || after[2]) {
      f.push(finding(
        "import-favicons",
        "the icons were not stored as expected (two sites with an icon, one without)",
        JSON.stringify({ result, after }),
        "visible bug",
        "hune/chrome/modules/HuneImportIcons.sys.mjs",
      ));
    }
    // Cancelled: sites that never answer; the run ends at once, no icon.
    await m.setContext("chrome");
    const t0 = Date.now();
    const cancelled = await m.executeScript(
      `const { HuneImportIcons } = ChromeUtils.importESModule("resource://hune-modules/HuneImportIcons.sys.mjs");
       const ac = new AbortController();
       window.setTimeout(() => ac.abort(), 700);
       return HuneImportIcons.fetch(arguments[0], { signal: ac.signal });`,
      [slow.map((x) => `${x.origin}/page`)],
    );
    const took = Date.now() - t0;
    d.cancelled = { ...cancelled, took };
    if (!cancelled.cancelled || cancelled.found !== 0 || took > 5000) {
      f.push(finding(
        "import-favicons",
        "cancelling the icon fetch does not stop it at once",
        JSON.stringify({ cancelled, took }),
        "visible bug",
        "hune/chrome/pages/import.js",
      ));
    }
  } finally {
    await quit(s);
    for (const x of [...sites, ...slow]) await x.close();
  }
}

async function iconsOf(
  m: Parameters<typeof openTab>[0],
  pages: string[],
): Promise<boolean[]> {
  // Back to the same tab afterwards: the content context follows the handle.
  const handle: string = await m.send("WebDriver:GetWindowHandle");
  await m.setContext("chrome");
  const r = await m.executeScript(
    `const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
     return Promise.all(arguments[0].map(async (u) => {
       try { return !!(await PlacesUtils.favicons.getFaviconForPage(Services.io.newURI(u))); }
       catch (_) { return false; }
     }));`,
    [pages],
  );
  await m.send("WebDriver:SwitchToWindow", { handle });
  await m.setContext("content");
  return r;
}

/**
 * CA-13: Brave, Ecosia, Qwant and You.com, when the search service lists
 * them, show their logo (an image that loaded); offline, a letter tile and
 * no broken image.
 */
export async function checkEnginesLogos(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<string | void> {
  const READ = `
    return [...document.querySelectorAll("#engines .engine")].map((e) => {
      const img = e.querySelector(".logo img");
      return { name: e.querySelector(".name").firstChild.textContent,
        image: !!img, loaded: !!img && img.complete && img.naturalWidth > 0,
        letter: !!e.querySelector(".logo.blank") };
    });
  `;
  const WANTED = /^(brave|ecosia|qwant|you\.com)/i;
  const run = async (
    prefs: Record<string, string | number | boolean>,
    wait: number,
  ) => {
    const s = await start(bin, {
      prefs: {
        "browser.aboutwelcome.enabled": false,
        "browser.search.region": "FR",
        ...prefs,
      },
    });
    try {
      await openWelcome(s.m, "search");
      await poll(
        () =>
          s.m.executeScript(
            "return document.querySelectorAll('#engines .engine').length;",
          ),
        (n: number) => n > 0,
        45,
      );
      let engines: Array<
        { name: string; image: boolean; loaded: boolean; letter: boolean }
      > = [];
      for (let i = 0; i < wait; i++) {
        engines = await s.m.executeScript(READ);
        if (engines.every((e) => e.loaded || !WANTED.test(e.name))) break;
        await sleep(1000);
      }
      return engines;
    } finally {
      await quit(s);
    }
  };
  const online = await run({}, 25);
  d.online = online;
  const wanted = online.filter((e) => WANTED.test(e.name));
  // A site that serves no icon to this runner (a bot wall, no /favicon.ico)
  // cannot be blamed on the page: the runner asks the site itself, and only
  // an engine whose icon the runner can get must show it.
  const SITES: Record<string, string> = {
    brave: "https://search.brave.com",
    ecosia: "https://www.ecosia.org",
    qwant: "https://www.qwant.com",
    "you.com": "https://you.com",
  };
  const served: Record<string, string> = {};
  for (const e of wanted) {
    if (e.loaded) continue;
    const site = SITES[
      Object.keys(SITES).find((k) => e.name.toLowerCase().startsWith(k)) ?? ""
    ];
    try {
      const res = await fetch(`${site}/favicon.ico`, {
        signal: AbortSignal.timeout(10_000),
      });
      const type = res.headers.get("content-type") ?? "";
      served[e.name] = `${res.status} ${type}`;
      await res.body?.cancel();
      if (!res.ok || !/^image\//.test(type)) {
        e.letter = true;
        continue;
      }
    } catch (error) {
      served[e.name] = String(error);
      continue;
    }
    f.push(finding(
      "engines-logos",
      `${e.name} shows no logo`,
      JSON.stringify(e),
      "visible bug",
      "hune/chrome/pages/welcome.js",
    ));
  }
  d.served = served;
  // Offline: nothing answers (a proxy that refuses); letters, no broken image.
  const offline = await run({
    "network.proxy.type": 1,
    "network.proxy.http": "127.0.0.1",
    "network.proxy.http_port": 9,
    "network.proxy.ssl": "127.0.0.1",
    "network.proxy.ssl_port": 9,
    "network.proxy.allow_hijacking_localhost": true,
  }, 3);
  d.offline = offline;
  for (const e of offline) {
    if (e.image && !e.loaded) {
      f.push(finding(
        "engines-logos",
        `${e.name} shows a broken image offline`,
        JSON.stringify(e),
        "visible bug",
        "hune/chrome/pages/welcome.js",
      ));
    }
  }
  if (!wanted.length) {
    return `none of Brave, Ecosia, Qwant, You.com is listed for this region (${
      online.map((e) => e.name).join(", ")
    })`;
  }
}

/**
 * CA-15: choosing another language changes the page's words and its
 * direction in place: the same document (marked before), never not drawn.
 */
export async function checkOnboardingLanguage(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, {
    prefs: { "browser.aboutwelcome.enabled": false },
  });
  const { m } = s;
  try {
    await openWelcome(m, "language");
    const before = await m.executeScript(`
      document.body.dataset.qaMarker = "same";
      return { lang: document.documentElement.lang, title: document.querySelector('.step[data-step="language"] h1').textContent };
    `);
    const target = before.lang === "fr" ? "de" : "fr";
    const samples = await m.executeScript(
      `return (async () => {
        document.querySelector('#language [data-lang="' + arguments[0] + '"]').click();
        const out = [];
        for (let i = 0; i < 12; i++) {
          out.push({ same: document.body.dataset.qaMarker === "same", ready: document.readyState,
            shown: document.querySelectorAll(".step:not([hidden])").length === 1,
            opacity: getComputedStyle(document.body).opacity });
          await new Promise((r) => setTimeout(r, 50));
        }
        return out;
      })();`,
      [target],
    );
    const after = await m.executeScript(`
      return { lang: document.documentElement.lang, title: document.querySelector('.step[data-step="language"] h1').textContent,
        selected: document.querySelector('#language [aria-checked="true"]')?.dataset.lang,
        marker: document.body.dataset.qaMarker, hasSkip: !!document.getElementById("skip") };
    `);
    d.language = { before, target, samples, after };
    if (
      after.marker !== "same" || samples.some((x: { same: boolean }) => !x.same)
    ) {
      f.push(finding(
        "onboarding-language",
        "changing the language reloads the page",
        JSON.stringify(after),
        "visible bug",
        "hune/chrome/pages/welcome.js",
      ));
    }
    if (
      samples.some((x: { ready: string; shown: boolean; opacity: string }) =>
        x.ready !== "complete" || !x.shown || x.opacity !== "1"
      )
    ) {
      f.push(finding(
        "onboarding-language",
        "a blank or half-drawn frame while the language changes",
        JSON.stringify(samples),
        "visible bug",
        "hune/chrome/pages/welcome.js",
      ));
    }
    if (
      after.lang !== target || after.selected !== target ||
      after.title === before.title
    ) {
      f.push(finding(
        "onboarding-language",
        `the page does not speak "${target}" after the click`,
        JSON.stringify({ before, after }),
        "visible bug",
        "hune/chrome/pages/i18n.js",
      ));
    }
  } finally {
    await quit(s);
  }
}

/**
 * CA-14: the Spaces step makes, edits (name, colour, icon) and removes
 * spaces with the mouse and the keyboard; "Open Hune" leaves the profile
 * with exactly those spaces and looks.
 */
export async function checkOnboardingSpaces(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, {
    prefs: { "browser.aboutwelcome.enabled": false },
  });
  const { m } = s;
  try {
    await openWelcome(m, "spaces");
    // Two rows to begin with; add three (the five of hune-spaces), the add
    // button goes away, remove one with the mouse, add it back.
    const built = await m.executeScript(`
      const rows = () => [...document.querySelectorAll("#spaces .sprow")];
      const add = document.getElementById("space-add");
      const out = { start: rows().length };
      for (let i = 0; i < 6 && !add.hidden; i++) add.click();
      out.max = rows().length;
      out.addHidden = add.hidden;
      rows()[2].querySelector(".spdel").click();
      out.afterRemove = rows().length;
      out.addBack = !add.hidden;
      return out;
    `);
    // Names, with the keyboard for one of them (typing in the field).
    await m.executeScript(`
      const set = (row, name) => {
        const input = row.querySelector(".spname input");
        input.focus();
        input.value = name;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      };
      const rows = [...document.querySelectorAll("#spaces .sprow")];
      set(rows[0], "Home base");
      set(rows[1], "Deep work");
      set(rows[2], "Reading");
      set(rows[3], "Travel plans");
    `);
    // Colour and icon of the second row, through the picker, by the keyboard
    // for the opening (Enter on the badge) and the mouse for the choice.
    const picked = await m.executeScript(`
      const row = document.querySelectorAll("#spaces .sprow")[1];
      const badge = row.querySelector(".spbadge");
      badge.focus();
      badge.click();
      const pop = document.querySelector(".splook");
      const out = { open: !!pop, colours: pop?.querySelectorAll(".swatch").length, icons: pop?.querySelectorAll(".pick").length };
      pop.querySelector('.swatch[data-color="teal"]').click();
      pop.querySelector('.pick[data-icon="leaf"]').click();
      out.badge = getComputedStyle(badge).backgroundColor;
      pop.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      out.closed = !document.querySelector(".splook");
      out.focusBack = document.activeElement === badge;
      return out;
    `);
    d.built = built;
    d.picked = picked;
    if (
      built.start !== 2 || built.max !== 5 || !built.addHidden ||
      built.afterRemove !== 4 || !built.addBack
    ) {
      f.push(finding(
        "onboarding-spaces",
        "the Spaces step does not add up to five rows, hide the add button at five, remove and add again",
        JSON.stringify(built),
        "visible bug",
        "hune/chrome/pages/welcome.js",
      ));
    }
    if (
      !picked.open || picked.colours !== 8 || picked.icons !== 16 ||
      !picked.closed || !picked.focusBack
    ) {
      f.push(finding(
        "onboarding-spaces",
        "the colour and icon picker does not open with 8 colours and 16 icons, then close with Escape giving the focus back",
        JSON.stringify(picked),
        "visible bug",
        "hune/chrome/pages/welcome.js",
      ));
    }
    // Open Hune: the tour ends, the spaces are made in the browser window.
    await m.executeScript("document.getElementById('next').click();");
    await m.setContext("chrome");
    const made = await poll(
      () =>
        m.executeScript(`
          const store = JSON.parse(Services.prefs.getStringPref("hune.workspaces.v4.store", "{}"));
          const names = new Map((store.data ?? []));
          const looks = JSON.parse(Services.prefs.getStringPref("hune.spaces.looks", "{}"));
          return (store.order ?? []).map((id) => ({ name: names.get(id)?.name, look: looks[id] ?? null }));
        `),
      (
        v: Array<
          { name: string; look: { icon: string; color: string } | null }
        >,
      ) =>
        v.length === 4 && v.every((x) => x.name) && v[1].look?.icon === "leaf",
      40,
    );
    d.made = made;
    const names = made.map((x: { name: string }) => x.name);
    if (
      JSON.stringify(names) !==
        JSON.stringify(["Home base", "Deep work", "Reading", "Travel plans"])
    ) {
      f.push(finding(
        "onboarding-spaces",
        "the spaces of the profile are not the ones of the step",
        JSON.stringify(made),
        "visible bug",
        "hune/chrome/modules/HuneFirstRun.sys.mjs",
      ));
    } else if (
      made[1].look?.color !== "teal" || made[1].look?.icon !== "leaf"
    ) {
      f.push(finding(
        "onboarding-spaces",
        "the colour and icon chosen for a space were not kept",
        JSON.stringify(made),
        "visible bug",
        "hune/chrome/modules/HuneFirstRun.sys.mjs",
      ));
    }
  } finally {
    await quit(s);
  }
}

export async function checkBookmarks(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, {
    prefs: { "browser.aboutwelcome.enabled": false },
  });
  const { m } = s;
  await sleep(5000); // default bookmarks are written after startup
  const r = await m.executeScript(`
    const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
    return PlacesUtils.withConnectionWrapper("hune-qa", async db => {
      const rows = await db.execute("SELECT b.title, p.url FROM moz_bookmarks b LEFT JOIN moz_places p ON p.id = b.fk WHERE b.parent NOT IN (0) AND b.guid NOT IN ('root________','menu________','toolbar_____','unfiled_____','mobile______','tags________')");
      return rows.map(r => ({ title: r.getResultByName("title"), url: r.getResultByName("url") }));
    });
  `);
  d.bookmarks = r;
  const mozilla = (r as Array<{ title: string; url: string }>).filter((b) =>
    /mozilla|firefox|floorp/i.test(`${b.title} ${b.url ?? ""}`)
  );
  if (mozilla.length) {
    f.push(finding(
      "bookmarks",
      "Mozilla or Floorp default bookmarks in a new profile",
      JSON.stringify(mozilla),
      "visible bug",
    ));
  }
  await quit(s);
}

/**
 * A profile made before the rename (docs/rename.md): its user.js sets
 * `floorp.*`, `noraneko.*` and `nora.*` prefs and its folder holds files
 * named after Floorp. After a start the features' own names must hold the
 * same values and nothing old may be left.
 */
export async function checkMigration(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const profile = Deno.makeTempDirSync({ prefix: "hune-qa-migration-" });
  Deno.writeTextFileSync(
    path.join(profile, "floorp-workspaces-sync-v2.json"),
    '{"qa":"kept"}',
  );
  Deno.mkdirSync(path.join(profile, "floorp-os"));
  Deno.writeTextFileSync(path.join(profile, "floorp-os", "state.json"), "{}");
  const s = await start(bin, {
    profile,
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "floorp.commandPalette.width": 777,
      "floorp.tabs.hoverReload.enabled": true,
      "floorp.tabs.autoUnload": '{"enabled":false,"qa":1}',
      "services.sync.prefs.sync.floorp.browser.note.memos": false,
      "noraneko.downloadbar.enable": true,
      "nora.tests.run_id": "qa-run",
    },
  });
  const { m } = s;
  const seen = await m.executeScript(`
    const p = Services.prefs;
    const old = ["floorp.", "noraneko.", "nora.tests.",
      "services.sync.prefs.sync.floorp.", "extensions.floorp."]
      .flatMap((x) => p.getChildList(x));
    return {
      width: p.getIntPref("hune.commandPalette.width", -1),
      hover: p.getBoolPref("hune.tabs.hoverReload.enabled", false),
      unload: p.getStringPref("hune.tabs.autoUnload", ""),
      memos: p.getBoolPref("services.sync.prefs.sync.hune.browser.note.memos", true),
      download: p.getBoolPref("hune.downloadbar.enable", false),
      runId: p.getStringPref("hune.tests.run_id", ""),
      old,
    };
  `);
  d.migrated = seen;
  const wrong: string[] = [];
  if (seen.width !== 777) wrong.push("hune.commandPalette.width");
  if (seen.hover !== true) wrong.push("hune.tabs.hoverReload.enabled");
  if (seen.unload !== '{"enabled":false,"qa":1}') {
    wrong.push("hune.tabs.autoUnload");
  }
  if (seen.memos !== false) {
    wrong.push("services.sync.prefs.sync.hune.browser.note.memos");
  }
  if (seen.download !== true) wrong.push("hune.downloadbar.enable");
  if (seen.runId !== "qa-run") wrong.push("hune.tests.run_id");
  if (seen.old.length > 0) wrong.push(`old prefs left: ${seen.old.join(", ")}`);
  const exists = (n: string) => existsSync(path.join(profile, n));
  const files = {
    oldFile: exists("floorp-workspaces-sync-v2.json"),
    newFile: exists("hune-workspaces-sync-v2.json"),
    oldDir: exists("floorp-os"),
    newDir: exists(path.join("hune-os", "state.json")),
  };
  d.files = files;
  if (files.oldFile || !files.newFile || files.oldDir || !files.newDir) {
    wrong.push(`profile files: ${JSON.stringify(files)}`);
  }
  if (wrong.length > 0) {
    f.push(finding(
      "migration",
      "a profile with Floorp's pref and file names is not carried over",
      wrong.join("\n"),
      "blocks daily use",
      "hune/chrome/modules/HunePrefMigration.sys.mjs",
    ));
  }
  await quit(s);
}
