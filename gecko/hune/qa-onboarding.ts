// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: checks `onboarding`, `bookmarks` and `migration`: first start and profile import.

import * as path from "@std/path";
import { existsSync } from "@std/fs";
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
import { luminance } from "./qa-sidebar.ts";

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
export interface FixtureBrowser {
  /** Folder under AppData\Roaming (`Mozilla/Firefox`, `zen`...). */
  dir: string;
  profile: string;
  /** Without content: the tile only. */
  empty?: boolean;
  /** Hand-made extensions.json with this many extensions (RC6, A10). */
  extensions?: number;
  /** An empty logins.json: the importer then offers the passwords row (RC10). */
  logins?: boolean;
  /** A hand-made zen-sessions.jsonlz4 (spaces, folders, tabs). */
  zenSession?: unknown;
  /** Every file of the profile dated this many days ago (not used lately). */
  oldDays?: number;
}

export interface Fixture {
  browsers: FixtureBrowser[];
  /** Web origins the bookmarks point at, in turn. */
  origins: string[];
  bookmarks: number;
  history: number;
  cookies: number;
  /** More pages, each visited `count` times with the visit type `type` (2: typed). */
  visits?: Array<{ url: string; count: number; type: number }>;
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
        for (const [n, v] of (spec.visits ?? []).entries()) {
          await places.execute("INSERT INTO moz_places VALUES (:id, :url, :title)",
            { id: 900000 + n, url: v.url, title: "Visited " + n });
          for (let j = 0; j < v.count; j++) {
            await places.execute("INSERT INTO moz_historyvisits VALUES (:id, :pid, :date, :type)",
              { id: 500000 + n * 1000 + j, pid: 900000 + n, date: (now - (j + 1) * 3600000) * 1000, type: v.type });
          }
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
      if (b.logins) {
        await IOUtils.writeUTF8(PathUtils.join(dir, "logins.json"), JSON.stringify({ nextId: 1, logins: [] }));
      }
      if (b.extensions) {
        const addons = [];
        for (let i = 0; i < b.extensions; i++) {
          addons.push({ id: "qa-ext-" + i + "@hune.test", type: "extension", location: "app-profile",
            userDisabled: i === 3, defaultLocale: { name: "Extension " + String(i).padStart(2, "0") },
            icons: { "48": "icon.png" }, rootURI: "jar:file:///nowhere/qa-ext-" + i + ".xpi!/" });
        }
        await IOUtils.writeUTF8(PathUtils.join(dir, "extensions.json"), JSON.stringify({ schemaVersion: 36, addons }));
      }
      if (b.zenSession) {
        await IOUtils.writeJSON(PathUtils.join(dir, "zen-sessions.jsonlz4"), b.zenSession, { compress: true });
      }
    }
    // The importer offers the browsers used last first (core.rankSources):
    // each browser listed is dated a minute before the one above it, so the
    // fixture's order is the order shown; oldDays dates one far back.
    for (const [i, b] of spec.browsers.entries()) {
      const dir = PathUtils.join(roaming, ...b.dir.split("/"), "Profiles", "qa.fixture");
      const then = b.oldDays ? now - b.oldDays * 86400000 : now - i * 60000;
      for (const f of await IOUtils.getChildren(dir)) await IOUtils.setModificationTime(f, then);
    }
    return base;
  })();
`;

/** What a local site was asked: the path and the headers that must be absent. */
interface Hit {
  path: string;
  referer: string | null;
  cookie: string | null;
}

/** A web server on a free local port, closed with the returned function. */
export function serve(
  handler: (req: Request) => Response | Promise<Response>,
): { origin: string; hits: Hit[]; close: () => Promise<void> } {
  const hits: Hit[] = [];
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen: () => {} },
    (req) => {
      hits.push({
        path: new URL(req.url).pathname,
        referer: req.headers.get("referer"),
        cookie: req.headers.get("cookie"),
      });
      return handler(req);
    },
  );
  return {
    origin: `http://127.0.0.1:${server.addr.port}`,
    hits,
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
export function iconSite(delayMs = 0, hasIcon = true) {
  return serve(async (req) => {
    if (new URL(req.url).pathname !== "/favicon.ico" || !hasIcon) {
      return new Response("", { status: 404 });
    }
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    return new Response(PNG, { headers: { "content-type": "image/png" } });
  });
}

/** Makes the fixture; returns the temporary folder it lives in. */
export async function plant(s: Session, fixture: Fixture): Promise<string> {
  await s.m.setContext("chrome");
  return await s.m.executeScript(PLANT_PROFILES, [fixture]);
}

/** Deletes the fixture's folder (the check's own temporary AppData). */
export async function unplant(
  s: Session,
  base: string | undefined,
): Promise<void> {
  if (!base) return;
  try {
    await s.m.setContext("chrome");
    await s.m.executeScript(
      "return IOUtils.remove(arguments[0], { recursive: true, ignoreAbsent: true });",
      [base],
    );
  } catch { /* the sandbox is deleted with the run */ }
}

export const FIREFOX = { dir: "Mozilla/Firefox", profile: "Fixture" };
const FOUR_BROWSERS: FixtureBrowser[] = [
  FIREFOX,
  { dir: "librewolf", profile: "Fixture", empty: true },
  { dir: "zen", profile: "Fixture", empty: true },
  { dir: "Waterfox", profile: "Fixture", empty: true },
];

/** Opens the welcome tour on a step and waits for its script to have run. */
export async function openWelcome(
  m: Parameters<typeof openTab>[0],
  step: string,
): Promise<void> {
  // On a profile whose tour was never done, Hune opens about:welcome by
  // itself 1.5 to 6.5 s after hune-theme starts in the window (openWelcome)
  // and selects that tab. A tab opened here before it went to the
  // background: no focus, timers throttled, lists left empty (the flakes of
  // rc14-import-icons, engines-brands, onboarding-spaces, logo-plates and
  // import-extensions, gecko/docs/ci-rules.md). Let that tab open first.
  await m.setContext("chrome");
  await poll(
    () =>
      m.executeScript(`
        if (Services.prefs.getBoolPref("hune.onboarding.done", false)) return true;
        if (performance.now() > 12000) return true;
        const tab = [...gBrowser.tabs].find((t) =>
          t.linkedBrowser.currentURI.spec.startsWith("about:welcome"));
        return !!tab && !tab.linkedBrowser.webProgress.isLoadingDocument;
      `),
    Boolean,
    15,
  );
  await openTab(m, `about:welcome?step=${step}`);
  await poll(
    () =>
      m.executeScript(
        "const s = document.querySelector('.step:not([hidden])'); return document.readyState === 'complete' && !!document.getElementById('next') && !!s && s.getBoundingClientRect().height > 0;",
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

/** The buttons under the step that reach out of the body's padding box. */
const ACTIONS_CUT = `
  const body = document.querySelector(".body");
  const box = body.getBoundingClientRect(), pad = getComputedStyle(body);
  const left = box.left + parseFloat(pad.paddingLeft);
  const right = Math.min(box.right - parseFloat(pad.paddingRight), innerWidth);
  const buttons = [...document.querySelectorAll(".actions button")]
    .filter((b) => b.getClientRects().length);
  return { buttons: buttons.map((b) => b.textContent.trim()),
    cut: buttons.filter((b) => {
      const r = b.getBoundingClientRect();
      return r.left < left - 1 || r.right > right + 1 || b.scrollWidth > b.clientWidth + 1;
    }).map((b) => b.textContent.trim()) };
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
  let base: string | undefined;
  try {
    base = await plant(s, {
      browsers: FOUR_BROWSERS,
      origins: [site.origin],
      bookmarks: 30,
      history: 100,
      cookies: 10,
    });
    // 1135 x 776: the default window Thomas tested (RC6, A4).
    const sizes: Array<[number, number]> = [[1440, 900], [1135, 776], [
      1024,
      768,
    ]];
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
      // The keyboard alone: open, move, choose.
      const select = button.closest(".hui-select");
      let changed = 0;
      select.addEventListener("change", () => changed++);
      const key = (k) => button.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
      key("ArrowDown");
      key("ArrowDown");
      key("Enter");
      out.keyboard = { value: select.value, changed, closed: !document.querySelector(".hui-list") };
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

    // The import step's buttons, with the longest labels, stay inside the
    // card at every width. Last: it changes the profile's language.
    const actions: Record<string, unknown> = {};
    for (const [w, h] of sizes) {
      for (const lang of ["de", "fr", "ru"]) {
        await m.setContext("chrome");
        await m.send("WebDriver:SetWindowRect", { width: w, height: h });
        await openWelcome(m, "language");
        await m.executeScript(
          `document.querySelector('[data-lang="${lang}"]').click();
          document.getElementById('skip').click();`,
        );
        await poll(
          () =>
            m.executeScript(
              "return !!document.querySelector('.browsers .browser') && !document.getElementById('change-source').hidden;",
            ),
          Boolean,
          30,
        );
        const bar = await m.executeScript(ACTIONS_CUT) as { cut: string[] };
        actions[`${lang} ${w}x${h}`] = bar;
        if (bar.cut.length) {
          f.push(finding(
            "onboarding-fit",
            `the import step's buttons are cut at ${w}x${h} (${lang})`,
            JSON.stringify(bar),
            "visible bug",
            "hune/chrome/pages/welcome.css",
          ));
        }
      }
    }
    d.actions = actions;
  } finally {
    await unplant(s, base);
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
  let base: string | undefined;
  try {
    base = await plant(s, {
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
      new (window.MutationObserver ?? MutationObserver)((records) => {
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
    // The Icons row (RC14, Thomas's last test): ticked by default, it waits
    // with the others, and its pass never runs before the bookmarks are in.
    const firstIcon = log.findIndex((e) => e[0] === "icons");
    const iconRun = log.findIndex((e) =>
      e[0] === "icons" && e[1] === "running"
    );
    const marksDone = log.findIndex((e) =>
      e[0] === "bookmarks" && e[1] === "done"
    );
    if (
      firstIcon < 0 || log[firstIcon][1] !== "waiting" ||
      (iconRun >= 0 && iconRun < marksDone)
    ) {
      f.push(finding(
        "import-progress",
        "the Icons row does not wait with the others, or runs before the bookmarks are in",
        JSON.stringify({ firstIcon, iconRun, marksDone }),
        "visible bug",
        "hune/chrome/pages/import.js",
      ));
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
    await unplant(s, base);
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
  const elsewhere = iconSite();
  const redirectTo = (location: string) =>
    serve(() => new Response(null, { status: 302, headers: { location } }));
  // Redirects are followed (fix-g2: http to https, apex to www, a CDN), each
  // hop checked as the first request: to a public host (this machine's test
  // server stands in for one under the test allowance) it is followed; into
  // the local network or off http(s) it is refused before it is sent.
  const redirecting = redirectTo(`${elsewhere.origin}/favicon.ico`);
  const PRIVATE_HOST = "10.255.255.1";
  const toPrivate = redirectTo(`http://${PRIVATE_HOST}/favicon.ico`);
  const iconFile = await Deno.makeTempFile({ suffix: ".png" });
  await Deno.writeFile(iconFile, PNG);
  const toFile = redirectTo(path.toFileUrl(iconFile).href);
  const big = serve(() =>
    new Response(new Uint8Array(300 * 1024), {
      headers: { "content-type": "image/png" },
    })
  );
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
    // Only the bookmarks and their icons. No site is asked before the
    // import's click.
    const before = sites.map((x) => x.hits.length);
    await m.executeScript(`
      for (const i of document.querySelectorAll(".what input.check")) if (!["bookmarks", "icons"].includes(i.value) && i.checked) i.click();
      const box = document.querySelector("#browsers .imp-icons");
      const seen = [];
      // A1: while the pass runs, "Try the others again" is never shown.
      new MutationObserver(() => {
        const again = box.querySelector(".imp-icons-again");
        if (box.dataset.running === "true" && again && !again.hidden) seen.push("shown while running");
        document.documentElement.dataset.qaAgain = JSON.stringify(seen);
      }).observe(box, { subtree: true, childList: true, attributes: true });
      document.getElementById("next").click();
    `);
    // A3: the pass starts with the import, no second click.
    const result = await poll<
      | {
        runs: string;
        running: string;
        found: string;
        total: string;
        done: string;
        again: boolean;
        status: string;
      }
      | null
    >(
      () =>
        m.executeScript(
          `const b = document.querySelector('#browsers .imp-icons'); if (!b || b.dataset.runs !== "1" || b.dataset.running !== "false") return null;
           const again = b.querySelector('.imp-icons-again');
           return { runs: b.dataset.runs, running: b.dataset.running, found: b.dataset.found, total: b.dataset.total, done: b.dataset.done,
             again: !!again && !again.hidden, status: b.querySelector('.imp-icons-status').textContent };`,
        ),
      Boolean,
      60,
    );
    const shownWhileRunning = JSON.parse(
      await m.executeScript(
        "return document.documentElement.dataset.qaAgain ?? '[]';",
      ),
    );
    // A2: the retry asks the one site that failed, and the count stays on
    // the same total.
    let retry: unknown = null;
    if (result?.again) {
      await m.executeScript(
        "document.querySelector('#browsers .imp-icons .imp-icons-again').click();",
      );
      retry = await poll(
        () =>
          m.executeScript(
            `const b = document.querySelector('#browsers .imp-icons'); return b.dataset.runs === "2" && b.dataset.running === "false"
               ? { asked: b.dataset.asked, total: b.dataset.total, found: b.dataset.found, done: b.dataset.done } : null;`,
          ),
        Boolean,
        30,
      );
    }
    const after = await iconsOf(
      m,
      sites.map((x) => `${x.origin}/page${sites.indexOf(x)}`),
    );
    d.icons = { before, result, shownWhileRunning, retry, after };
    if (before.some((n) => n > 0)) {
      f.push(finding(
        "import-favicons",
        "a site was asked for its icon before the import's click",
        JSON.stringify(before),
        "visible bug",
        "hune/chrome/modules/HuneImportIcons.sys.mjs",
      ));
    }
    if (!result) {
      f.push(finding(
        "import-favicons",
        "the icon pass did not start and end with the import",
        "no finished pass",
        "visible bug",
        "hune/chrome/pages/import.js",
      ));
      return;
    }
    if (shownWhileRunning.length) {
      f.push(finding(
        "import-favicons",
        "A1: 'Try the others again' shows while the icon pass is running",
        JSON.stringify(shownWhileRunning),
        "visible bug",
        "hune/chrome/pages/import.css",
      ));
    }
    if (
      result.found !== "2" || result.total !== "3" || result.done !== "3" ||
      !result.again || !after[0] || !after[1] || after[2]
    ) {
      f.push(finding(
        "import-favicons",
        "the icons were not stored as expected (two sites with an icon, one without, a retry offered after the pass)",
        JSON.stringify({ result, after }),
        "visible bug",
        "hune/chrome/modules/HuneImportIcons.sys.mjs",
      ));
    }
    const r2 = retry as
      | { asked: string; total: string; found: string; done: string }
      | null;
    if (
      !r2 || r2.asked !== "1" || r2.total !== "3" ||
      Number(r2.done) > Number(r2.total) || Number(r2.found) > Number(r2.total)
    ) {
      f.push(finding(
        "import-favicons",
        "A2: the retry does not ask exactly the failed sites, or the count leaves its total",
        JSON.stringify(retry),
        "visible bug",
        "hune/chrome/modules/HuneImportIcons.sys.mjs",
      ));
    }
    // No cookie and no referrer went out, on a redirect hop either; a
    // redirect to a public host is followed, one into the local network or
    // off http(s) is not (no request opened to it); an icon past the byte
    // limit is not stored; off the test allowance a loopback site is not
    // asked at all.
    await m.setContext("chrome");
    const limits = await m.executeScript(
      `const { HuneImportIcons } = ChromeUtils.importESModule("resource://hune-modules/HuneImportIcons.sys.mjs");
       const [redirecting, toPrivate, toFile, big, plain, privateHost] = arguments[0];
       const run = (u) => HuneImportIcons.fetch([u], { signal: new AbortController().signal });
       const opened = [];
       const observer = {
         observe(subject) {
           try {
             const host = subject.QueryInterface(Ci.nsIChannel).URI.host;
             if (host === privateHost) opened.push(host);
           } catch (_) {}
         },
       };
       Services.obs.addObserver(observer, "http-on-opening-request");
       return (async () => {
         try {
           const out = {
             redirect: await run(redirecting + "/p"),
             toPrivate: await run(toPrivate + "/p"),
             toFile: await run(toFile + "/p"),
             big: await run(big + "/p"),
           };
           Services.prefs.setBoolPref("hune.test.allowLocalIcons", false);
           out.loopback = await run(plain + "/p");
           out.privateOpened = opened.length;
           return out;
         } finally {
           Services.obs.removeObserver(observer, "http-on-opening-request");
         }
       })();`,
      [[
        redirecting.origin,
        toPrivate.origin,
        toFile.origin,
        big.origin,
        sites[0].origin,
        PRIVATE_HOST,
      ]],
    );
    const leaks = [...sites, elsewhere, redirecting].flatMap((x) => x.hits)
      .filter((h) => h.referer !== null || h.cookie !== null);
    const plainHits = sites[0].hits.length;
    d.limits = {
      limits,
      leaks,
      followed: elsewhere.hits.length,
      plainHits,
    };
    if (
      leaks.length || !elsewhere.hits.length || limits.redirect.found !== 1 ||
      limits.toPrivate.found || limits.privateOpened ||
      limits.toFile.found || limits.big.found || limits.loopback.total !== 0
    ) {
      f.push(finding(
        "import-favicons",
        "an icon request leaked a cookie or referrer, missed a redirect to a public host, followed one into the local network or off http(s), passed the size limit or reached this machine without the test allowance",
        JSON.stringify(d.limits),
        "visible bug",
        "hune/chrome/modules/HuneImportIcons.sys.mjs",
      ));
    }
    // Cancelled: sites that never answer; the run ends at once, no icon.
    await m.executeScript(
      'Services.prefs.setBoolPref("hune.test.allowLocalIcons", true);',
    );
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
    await unplant(s, base);
    await quit(s);
    for (
      const x of [
        ...sites,
        ...slow,
        elsewhere,
        redirecting,
        toPrivate,
        toFile,
        big,
      ]
    ) {
      await x.close();
    }
    await Deno.remove(iconFile).catch(() => {});
  }
}

/**
 * RC6 A3: the icon pass is part of the import and fast. 60 local sites with
 * an icon (two of them slow, answering in 2 s) and two without,
 * 300 bookmarks: once the import is done, under 5 % of the bookmarks are
 * left without an icon within a time budget, and about:bookmarks does not
 * offer to fetch missing icons.
 */
export async function checkImportIconsBudget(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const sites = [
    ...Array.from({ length: 58 }, () => iconSite()),
    iconSite(2000),
    iconSite(2000),
    iconSite(0, false),
    iconSite(0, false),
  ];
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
      bookmarks: 300,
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
      document.getElementById("next").click();
    `);
    const t0 = Date.now();
    await m.setContext("chrome");
    const state = await poll<Record<string, unknown> | null>(
      () =>
        m.executeScript(
          `const { HuneImportIcons } = ChromeUtils.importESModule("resource://hune-modules/HuneImportIcons.sys.mjs");
           const st = HuneImportIcons.state();
           return st.runs >= 1 && !st.running ? st : null;`,
        ),
      Boolean,
      90,
    );
    const took = Date.now() - t0;
    // Asked the way the tabs and about:bookmarks ask: an icon found at the
    // site's /favicon.ico is stored as the site's root icon, with no row in
    // moz_pages_w_icons, so counting that table reads every bookmark as bare.
    const ratio = await m.executeScript(`
      return (async () => {
        const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
        const db = await PlacesUtils.promiseDBConnection();
        const rows = await db.execute(
          "SELECT p.url FROM moz_bookmarks b JOIN moz_places p ON p.id = b.fk WHERE b.type = 1 AND substr(p.url, 1, 4) = 'http'");
        const has = await Promise.all(rows.map(async (r) => {
          try { return !!(await PlacesUtils.favicons.getFaviconForPage(Services.io.newURI(r.getResultByName("url")))); }
          catch (_) { return false; }
        }));
        return { bookmarks: rows.length, without: has.filter((x) => !x).length };
      })();
    `);
    await m.setContext("content");
    await openTab(m, "about:bookmarks");
    await sleep(3000);
    const offer = await m.executeScript(
      "return !!document.querySelector('.fav-offer');",
    );
    d.budget = { state, took, ratio, offer };
    const share = ratio.bookmarks ? ratio.without / ratio.bookmarks : 1;
    if (!state || share >= 0.05 || took > 30_000) {
      f.push(finding(
        "import-icons-budget",
        "after an import more than 5 % of the bookmarks have no icon, or the pass took over 30 s",
        JSON.stringify(d.budget),
        "visible bug",
        "hune/chrome/modules/HuneImportIcons.sys.mjs",
      ));
    }
    if (offer) {
      f.push(finding(
        "import-icons-budget",
        "about:bookmarks still offers to fetch missing icons after the import",
        JSON.stringify(d.budget),
        "visible bug",
        "hune/chrome/pages/favicons.js",
      ));
    }
  } finally {
    await unplant(s, base);
    await quit(s);
    for (const x of sites) await x.close();
  }
}

/**
 * RC6 A10: after an import from a Firefox-family browser, the Extensions
 * mini step lists every extension of a hand-made profile (40), ticked
 * except the disabled one, in a list that scrolls on its own while the step
 * fits its window, with a search and all / none; going on with none ticked
 * installs nothing. No real profile is read.
 */
export async function checkImportExtensions(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, {
    prefs: { "browser.aboutwelcome.enabled": false },
  });
  const { m } = s;
  let base: string | undefined;
  try {
    base = await plant(s, {
      browsers: [{ dir: "zen", profile: "Fixture", extensions: 40 }],
      origins: ["http://127.0.0.1:9"],
      bookmarks: 5,
      history: 0,
      cookies: 0,
    });
    await m.setContext("chrome");
    await m.send("WebDriver:SetWindowRect", { width: 1135, height: 776 });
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
      for (const i of document.querySelectorAll(".what input.check")) if (i.value !== "bookmarks" && i.checked) i.click();
      document.getElementById("next").click();
    `);
    const step = await poll(
      () =>
        m.executeScript(
          `return document.querySelector(".step:not([hidden])")?.dataset.step === "extensions" && document.querySelectorAll("#extensions .imp-ext-item").length ? "extensions" : "";`,
        ),
      (v: string) => v === "extensions",
      60,
    );
    if (step !== "extensions") {
      f.push(finding(
        "import-extensions",
        "no Extensions step after an import from a profile with extensions",
        String(step),
        "visible bug",
        "hune/chrome/pages/welcome.js",
      ));
      return;
    }
    const seen = await m.executeScript(`
      const items = [...document.querySelectorAll("#extensions .imp-ext-item")];
      const list = document.querySelector("#extensions .imp-ext-list");
      const content = document.querySelector(".step:not([hidden]) .content");
      const out = {
        rows: items.length,
        ticked: items.filter((li) => li.querySelector("input").checked).length,
        disabledRowUnticked: !items.find((li) => li.dataset.key === "qa-ext-3@hune.test")?.querySelector("input").checked,
        listScrolls: list.scrollHeight > list.clientHeight,
        stepFits: content.scrollHeight <= content.clientHeight + 1,
        count: document.querySelector("#extensions .ext-count").textContent,
        next: document.getElementById("next").textContent,
      };
      const search = document.querySelector("#extensions .ext-search");
      search.value = "extension 1";
      search.dispatchEvent(new Event("input"));
      out.searched = items.filter((li) => !li.hidden).length;
      search.value = "";
      search.dispatchEvent(new Event("input"));
      document.querySelector("#extensions .ext-none").click();
      out.afterNone = items.filter((li) => li.querySelector("input").checked).length;
      out.nextAfterNone = document.getElementById("next").textContent;
      document.querySelector("#extensions .ext-all").click();
      out.afterAll = items.filter((li) => li.querySelector("input").checked).length;
      document.querySelector("#extensions .ext-none").click();
      document.getElementById("next").click();
      return out;
    `);
    const after = await poll(
      () =>
        m.executeScript(
          'return document.querySelector(".step:not([hidden])")?.dataset.step ?? "";',
        ),
      (v: string) => v === "search",
      10,
    );
    await m.setContext("chrome");
    const queued = await m.executeScript(
      'return Object.keys(ChromeUtils.importESModule("resource://hune-modules/HuneImportExtensions.sys.mjs").HuneImportExtensions.queued()).length;',
    );
    d.extensions = { ...seen, after, queued };
    const ok = seen.rows === 40 && seen.ticked === 39 &&
      seen.disabledRowUnticked && seen.listScrolls && seen.stepFits &&
      seen.searched === 10 && seen.afterNone === 0 && seen.afterAll === 40 &&
      seen.nextAfterNone !== seen.next && after === "search" && queued === 0;
    if (!ok) {
      f.push(finding(
        "import-extensions",
        "the Extensions step does not list, tick, search, scroll or go on as expected",
        JSON.stringify(d.extensions),
        "visible bug",
        "hune/chrome/pages/import.js",
      ));
    }
  } finally {
    await unplant(s, base);
    await quit(s);
  }
}

/**
 * The import step's browser cards, as drawn: each card's ring (its inset
 * box-shadow), outline and the page's tokens they should use. `arguments[0]`
 * is the name of a card to mark as hovered in the result.
 */
const CARD_RINGS = `
  return (async () => {
  // Transitions (hover, choice) run to their end before anything is read.
  await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {})));
  const probe = (v) => {
    const i = document.createElement("i");
    i.style.color = v;
    document.body.append(i);
    const c = getComputedStyle(i).color;
    i.remove();
    return c;
  };
  const ring = (s) => {
    const m = /^(rgba?\\([^)]*\\)|color\\([^)]*\\)) 0px 0px 0px ([\\d.]+)px inset/.exec(s);
    return m ? { colour: m[1], width: Number(m[2]) } : { colour: "none", width: 0, raw: s };
  };
  const cards = [...document.querySelectorAll(".browsers .browser")].map((b) => {
    const cs = getComputedStyle(b);
    return { name: b.querySelector(".name").textContent,
      checked: b.getAttribute("aria-checked") === "true",
      ring: ring(cs.boxShadow),
      outline: { width: parseFloat(cs.outlineWidth) || 0, style: cs.outlineStyle, colour: cs.outlineColor },
      focusVisible: b.matches(":focus-visible"),
      hovered: b.matches(":hover") };
  });
  let under = document.querySelector(".browsers");
  while (under && /^rgba\\(.*, 0\\)$|^transparent$/.test(getComputedStyle(under).backgroundColor)) under = under.parentElement;
  return { theme: document.documentElement.getAttribute("hune-theme"),
    background: under ? getComputedStyle(under).backgroundColor : "",
    tokens: { dusk: probe("var(--dusk)"), line: probe("var(--line)"), focus: probe("var(--focus)"), accent: probe("var(--accent)") },
    cards };
  })();
`;

/** Relative luminance of a CSS rgb() colour opaque enough to count, else null. */
export function colourLuminance(colour: string): number | null {
  const m = /rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)/.exec(colour);
  if (!m || (m[4] !== undefined && Number(m[4]) < 0.5)) return null;
  return luminance([Number(m[1]), Number(m[2]), Number(m[3])]);
}

type CardRing = {
  name: string;
  checked: boolean;
  ring: { colour: string; width: number };
  outline: { width: number; style: string; colour: string };
  focusVisible: boolean;
  hovered: boolean;
};
type CardRings = {
  theme: string;
  background: string;
  tokens: { dusk: string; line: string; focus: string; accent: string };
  cards: CardRing[];
};

/**
 * Thomas's test (fix-v2): the chosen browser of the import step (his Zen
 * profile) wore a near-white ring at night, the sand action colour, odd on
 * that card. Day and night, with Zen chosen: the chosen card's ring is the
 * dusk detail colour 2 px wide, the others keep the 1 px line, a hovered
 * card's ring takes some dusk, a card reached with the keyboard has the
 * 2 px focus outline; at night no ring or outline is near-white.
 */
export async function checkImportCardRing(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, {
    // No first-run tour of its own: only the tab this check opens.
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "hune.onboarding.done": true,
    },
  });
  const { m } = s;
  let base: string | undefined;
  const bad = (what: string, got: unknown) =>
    f.push(finding(
      "import-card-ring",
      what,
      JSON.stringify(got),
      "visible bug",
      "hune/chrome/pages/import.css",
    ));
  const pointer = (x: number, y: number) =>
    m.send("WebDriver:PerformActions", {
      actions: [{
        type: "pointer",
        id: "mouse",
        parameters: { pointerType: "mouse" },
        actions: [{ type: "pointerMove", x, y, origin: "viewport" }],
      }],
    });
  try {
    base = await plant(s, {
      browsers: [
        { dir: "zen", profile: "Fixture" },
        FIREFOX,
        { dir: "librewolf", profile: "Fixture", empty: true },
      ],
      origins: ["http://127.0.0.1:9"],
      bookmarks: 3,
      history: 3,
      cookies: 1,
    });
    for (const theme of ["day", "night"]) {
      await m.setContext("chrome");
      await m.send("WebDriver:SetWindowRect", { width: 1135, height: 776 });
      await m.executeScript(
        `Services.prefs.setStringPref("hune.theme.mode", arguments[0]);`,
        [theme],
      );
      await openWelcome(m, "import");
      await poll(
        () =>
          m.executeScript(
            "return document.querySelectorAll('.browsers .browser').length;",
          ),
        (n: number) => n >= 3,
        60,
      );
      await poll(
        () =>
          m.executeScript(
            "return document.documentElement.getAttribute('hune-theme');",
          ),
        (v: string) => v === theme,
        10,
      );
      // Zen chosen with the mouse, as Thomas did; then the pointer and the
      // focus away: the card at rest.
      const zen = await m.executeScript(`
        const b = [...document.querySelectorAll(".browsers .browser")].find((x) => /^Zen/.test(x.querySelector(".name").textContent));
        if (!b) return null;
        const r = b.getBoundingClientRect();
        return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
      `) as { x: number; y: number } | null;
      if (!zen) {
        bad(`${theme}: no Zen card in the import step`, null);
        continue;
      }
      await m.send("WebDriver:PerformActions", {
        actions: [{
          type: "pointer",
          id: "mouse",
          parameters: { pointerType: "mouse" },
          actions: [
            { type: "pointerMove", x: zen.x, y: zen.y, origin: "viewport" },
            { type: "pointerDown", button: 0 },
            { type: "pointerUp", button: 0 },
          ],
        }],
      });
      await pointer(2, 2);
      await m.executeScript("document.activeElement?.blur();");
      await sleep(400);
      const rest = await m.executeScript(CARD_RINGS) as CardRings;
      Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
      await Deno.writeFile(
        path.join(OUT, "shots", `import-card-ring-${theme}.png`),
        await m.takeScreenshot({ full: false }),
      );
      // Hover the next card.
      const other = await m.executeScript(`
        const b = [...document.querySelectorAll(".browsers .browser")].find((x) => x.getAttribute("aria-checked") !== "true");
        const r = b.getBoundingClientRect();
        return { name: b.querySelector(".name").textContent, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
      `) as { name: string; x: number; y: number };
      await pointer(other.x, other.y);
      const hover = await poll(
        () => m.executeScript(CARD_RINGS) as Promise<CardRings>,
        (r) => !!r?.cards.find((c) => c.name === other.name)?.hovered,
        5,
      ) as CardRings;
      await pointer(2, 2);
      // The keyboard: Tab from the first card to the second.
      await m.executeScript(
        `document.querySelector(".browsers .browser").focus();`,
      );
      await m.send("WebDriver:PerformActions", {
        actions: [{
          type: "key",
          id: "keyboard",
          actions: [{ type: "keyDown", value: "" }, {
            type: "keyUp",
            value: "",
          }],
        }],
      });
      await sleep(400);
      const focus = await m.executeScript(CARD_RINGS) as CardRings;
      await m.send("WebDriver:ReleaseActions", {});
      d[theme] = { rest, hover, focus };

      const t = rest.tokens;
      if (rest.theme !== theme) {
        bad(`${theme}: the page is not in ${theme}`, rest.theme);
      }
      const chosen = rest.cards.filter((c) => c.checked);
      if (chosen.length !== 1 || !/^Zen/.test(chosen[0].name)) {
        bad(`${theme}: Zen is not the one chosen card`, rest.cards);
      }
      for (const c of chosen) {
        if (c.ring.width !== 2 || c.ring.colour !== t.dusk) {
          bad(
            `${theme}: the chosen card's ring is not 2 px of the dusk colour`,
            { ring: c.ring, dusk: t.dusk, accent: t.accent },
          );
        }
        const a = colourLuminance(c.ring.colour),
          b = colourLuminance(rest.background);
        const ratio = a === null || b === null
          ? 0
          : (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        if (ratio < 3) {
          bad(`${theme}: the chosen card's ring is under 3:1 on its page`, {
            ring: c.ring.colour,
            background: rest.background,
            ratio: Math.round(ratio * 100) / 100,
          });
        }
      }
      for (const c of rest.cards.filter((c) => !c.checked)) {
        if (c.ring.width !== 1 || c.ring.colour !== t.line) {
          bad(`${theme}: a card at rest is not ringed with the 1 px line`, {
            card: c.name,
            ring: c.ring,
            line: t.line,
          });
        }
      }
      for (const c of rest.cards) {
        if (c.outline.style !== "none" && c.outline.width > 0) {
          bad(`${theme}: a card at rest has an outline`, c);
        }
      }
      const h = hover.cards.find((c) => c.name === other.name);
      if (
        !h?.hovered || h.ring.colour === t.line || h.ring.colour === t.accent
      ) {
        bad(`${theme}: a hovered card's ring does not take the dusk colour`, h);
      }
      const fv = focus.cards.find((c) => c.focusVisible);
      if (
        !fv || fv.outline.style !== "solid" || fv.outline.width !== 2 ||
        fv.outline.colour !== t.focus
      ) {
        bad(`${theme}: the card reached with Tab has no 2 px focus outline`, {
          card: fv,
          focus: t.focus,
        });
      }
      if (theme === "night") {
        const bright = [...rest.cards, ...hover.cards, ...focus.cards]
          .flatMap((c) => [
            c.ring.colour,
            c.outline.style === "none" ? "" : c.outline.colour,
          ])
          .filter((col) => (colourLuminance(col) ?? 0) > 0.7);
        if (bright.length) {
          bad("night: a card's ring or outline is near-white", bright);
        }
      }
    }
  } finally {
    await unplant(s, base);
    await quit(s);
  }
}

/**
 * X1: the theme, language and search steps ringed their chosen card in the
 * sand action colour, near-white at night, unlike the import card (fix-v2).
 * Every chosen card and its radio take the dusk colour, day and night.
 */
export async function checkOnboardingRings(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, {
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "hune.onboarding.done": true,
    },
  });
  const { m } = s;
  const PROBE = `
    const i = document.createElement("i");
    i.style.color = "var(--dusk)";
    document.body.append(i);
    const dusk = getComputedStyle(i).color;
    i.remove();
    const step = document.querySelector(".step:not([hidden])");
    const on = [...step.querySelectorAll('[aria-checked="true"]')];
    return { dusk, theme: document.documentElement.getAttribute("hune-theme"),
      shadows: on.map((e) => getComputedStyle(e).boxShadow)
        .concat(on.flatMap((e) => [...e.querySelectorAll(".radio")].map((r) => getComputedStyle(r).boxShadow))) };
  `;
  try {
    await m.setContext("chrome");
    await m.send("WebDriver:SetWindowRect", { width: 1135, height: 776 });
    for (const theme of ["day", "night"]) {
      await m.executeScript(
        `Services.prefs.setStringPref("hune.theme.mode", arguments[0]);`,
        [theme],
      );
      for (const step of ["theme", "language", "search"]) {
        await openWelcome(m, step);
        const r = await poll(
          () =>
            m.executeScript(PROBE) as Promise<
              { dusk: string; theme: string; shadows: string[] }
            >,
          (v) => v.theme === theme && v.shadows.length > 0,
          30,
        );
        d[`${theme}-${step}`] = r;
        for (const sh of r.shadows) {
          const col = /^(rgba?\([^)]*\))/.exec(sh)?.[1];
          if (col !== r.dusk) {
            bad(
              f,
              `${theme}: the chosen card of the ${step} step is not ringed in the dusk colour`,
              { shadow: sh, dusk: r.dusk },
            );
          }
        }
      }
    }
  } finally {
    await quit(s);
  }
}

function bad(f: Finding[], what: string, got: unknown): void {
  f.push(finding(
    "onboarding-rings",
    what,
    JSON.stringify(got),
    "visible bug",
    "hune/chrome/pages/welcome.css",
  ));
}

/**
 * X1: at 1135 px wide the import cards cut their texts ("Libre...",
 * "Profil p..."). Each card's name and its profile line show whole, in
 * English, French and German, and the step still fits with no scroll.
 */
export async function checkImportNames(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  for (const lang of ["en-US", "fr", "de"]) {
    const s = await start(bin, {
      prefs: {
        "browser.aboutwelcome.enabled": false,
        "hune.onboarding.done": true,
        "intl.locale.requested": lang,
      },
    });
    const { m } = s;
    let base: string | undefined;
    try {
      base = await plant(s, {
        browsers: [
          FIREFOX,
          { dir: "librewolf", profile: "Fixture", empty: true },
          { dir: "zen", profile: "Fixture", empty: true },
          { dir: "Waterfox", profile: "Fixture", empty: true },
        ],
        origins: ["http://127.0.0.1:9"],
        bookmarks: 1,
        history: 1,
        cookies: 1,
      });
      await m.setContext("chrome");
      await m.send("WebDriver:SetWindowRect", { width: 1135, height: 776 });
      await openWelcome(m, "import");
      await poll(
        () =>
          m.executeScript(
            "return document.querySelectorAll('.browsers .browser').length;",
          ),
        (n: number) => n >= 4,
        60,
      );
      await sleep(500);
      const r = await m.executeScript(`
        const cut = [...document.querySelectorAll(".browsers .browser .name, .browsers .browser .s")]
          .filter((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)
          .map((e) => e.textContent);
        const c = document.querySelector(".step:not([hidden]) .content");
        return { cut, fits: c.scrollHeight <= c.clientHeight + 1, window: innerWidth + "x" + innerHeight,
          cards: [...document.querySelectorAll(".browsers .browser")].map((b) => Math.round(b.getBoundingClientRect().width) + "x" + Math.round(b.getBoundingClientRect().height)) };
      `) as { cut: string[]; fits: boolean; window: string; cards: string[] };
      d[lang] = r;
      if (r.cut.length) {
        f.push(finding(
          "import-names",
          `${lang}: an import card cuts its text at 1135 px`,
          JSON.stringify(r),
          "visible bug",
          "hune/chrome/pages/import.css",
        ));
      }
      if (!r.fits) {
        f.push(finding(
          "import-names",
          `${lang}: the import step scrolls at 1135 x 776`,
          JSON.stringify(r),
          "visible bug",
          "hune/chrome/pages/import.css",
        ));
      }
    } finally {
      await unplant(s, base);
      await quit(s);
    }
  }
}

/**
 * X1: hune://extensions with nothing installed drew its "No extension yet"
 * text under a blank band (base.css gives `.empty` a 34 px top margin). The
 * text starts one padding under the card's top edge.
 */
export async function checkExtensionsEmptyCard(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, {
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "hune.onboarding.done": true,
    },
  });
  const { m } = s;
  try {
    await openTab(m, "about:hune-extensions");
    const r = await poll(
      () =>
        m.executeScript(`
          const list = document.getElementById("extensions");
          const e = list?.querySelector(".empty");
          if (!e) return null;
          const a = list.getBoundingClientRect(), b = e.getBoundingClientRect();
          return { list: Math.round(a.height), above: Math.round(b.top - a.top), below: Math.round(a.bottom - b.bottom), margin: getComputedStyle(e).marginTop };`),
      (v) => !!v,
      30,
    ) as { list: number; above: number; below: number; margin: string };
    d.card = r;
    if (r.above > 1 || r.below > 1) {
      f.push(finding(
        "ext-empty-card",
        "the empty extensions card has a blank band around its text",
        JSON.stringify(r),
        "visible bug",
        "hune/chrome/pages/extensions.css",
      ));
    }
  } finally {
    await quit(s);
  }
}

/** The plate of every logo matched by `selector`, as the page draws it. */
const READ_PLATES = `
  return [...document.querySelectorAll(arguments[0])].map((p) => {
    const cs = getComputedStyle(p);
    const r = p.getBoundingClientRect();
    const img = p.querySelector("img");
    return { w: Math.round(r.width), h: Math.round(r.height),
      radius: cs.borderTopLeftRadius, bg: cs.backgroundColor,
      src: img ? img.currentSrc || img.src : "",
      shown: img ? img.complete && img.naturalWidth > 0 : !!p.textContent.trim() };
  });
`;

/**
 * RC6, Thomas: one plate under every engine and browser logo, on every
 * page, day and night: the same size, rounding and white, each logo drawn
 * (or its letter), and Google's mark the real G.
 */
export async function checkLogoPlates(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  type Plate = {
    w: number;
    h: number;
    radius: string;
    bg: string;
    src: string;
    shown: boolean;
  };
  const s = await start(bin, {
    prefs: { "browser.aboutwelcome.enabled": false },
  });
  const { m } = s;
  let base: string | undefined;
  const seen: Record<string, Plate[]> = {};
  try {
    base = await plant(s, {
      browsers: FOUR_BROWSERS,
      origins: ["http://127.0.0.1:9"],
      bookmarks: 3,
      history: 0,
      cookies: 0,
    });
    for (const theme of ["day", "night"]) {
      await m.setContext("chrome");
      await m.executeScript(
        `Services.prefs.setStringPref("hune.theme.mode", arguments[0]);`,
        [theme],
      );
      await openWelcome(m, "search");
      seen[`welcome-engines-${theme}`] = await poll<Plate[]>(
        () => m.executeScript(READ_PLATES, ["#engines .engine .logo"]),
        (v) => v.length > 0 && v.every((p) => p.shown),
        30,
      ) ?? [];
      await openWelcome(m, "import");
      seen[`welcome-browsers-${theme}`] = await poll<Plate[]>(
        () => m.executeScript(READ_PLATES, [".browsers .browser .logo"]),
        (v) => v.length > 0 && v.every((p) => p.shown),
        30,
      ) ?? [];
      await openTab(m, "about:settings#search");
      seen[`settings-engines-${theme}`] = await poll<Plate[]>(
        () => m.executeScript(READ_PLATES, [".engine .engine-icon"]),
        (v) => v.length > 0 && v.every((p) => p.shown),
        30,
      ) ?? [];
    }
    d.plates = seen;
    const all = Object.entries(seen).flatMap(([k, v]) =>
      v.map((p) => ({ k, ...p }))
    );
    const odd = all.filter((p) =>
      p.w !== 32 || p.h !== 32 || p.radius !== "8px" ||
      p.bg !== "rgb(255, 255, 255)" || !p.shown
    );
    if (!all.length || odd.length) {
      f.push(finding(
        "logo-plates",
        "a logo is not on the shared 32 px white plate rounded 8 px, or does not show",
        JSON.stringify(odd.slice(0, 10)),
        "visible bug",
        "hune/chrome/theme/tokens.css",
      ));
    }
    for (const k of Object.keys(seen)) {
      if (!seen[k].length) {
        f.push(finding(
          "logo-plates",
          `no logo found in ${k}`,
          "",
          "visible bug",
          "hune/chrome/pages",
        ));
      }
    }
    const google = all.filter((p) => /google/i.test(p.src));
    if (google.some((p) => !p.src.endsWith("/engines/google.svg"))) {
      f.push(finding(
        "logo-plates",
        "Google's tile does not use the packaged four-colour G",
        JSON.stringify(google),
        "visible bug",
        "hune/chrome/pages/engines/google.svg",
      ));
    }
  } finally {
    await unplant(s, base);
    await quit(s);
  }
}

async function iconsOf(
  m: Parameters<typeof openTab>[0],
  pages: string[],
): Promise<boolean[]> {
  // Back to the same tab afterwards, found as openTab does.
  await m.setContext("chrome");
  const id = String(
    await m.executeScript(
      "return gBrowser.selectedBrowser.browsingContext?.id ?? '';",
    ),
  );
  const r = await m.executeScript(
    `const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
     return Promise.all(arguments[0].map(async (u) => {
       try { return !!(await PlacesUtils.favicons.getFaviconForPage(Services.io.newURI(u))); }
       catch (_) { return false; }
     }));`,
    [pages],
  );
  const handles: string[] = await m.send("WebDriver:GetWindowHandles");
  await m.send("WebDriver:SwitchToWindow", {
    handle: handles.includes(id) ? id : handles[handles.length - 1],
  });
  await m.setContext("content");
  return r;
}

/**
 * CA-13: an engine tile shows the engine's logo, from the engine's own site
 * when the search service has none, and a letter when the site has none.
 * Deterministic: four engines are added on local servers (the test pref
 * `hune.test.allowLocalIcons` lets the icon request reach them) — one with
 * /favicon.ico, one whose page names its icon, one with none, one that
 * redirects to another server — and the tiles are read. The same call with
 * the pref off must not reach any server, and no request may carry a cookie
 * or a referrer. Brave, Ecosia, Qwant and You.com on the real internet are
 * read as information only (`details.internet`), never as a finding.
 */
export async function checkEnginesLogos(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const READ = `
    return [...document.querySelectorAll("#engines .engine")].map((e) => {
      const img = e.querySelector(".logo img");
      return { name: e.querySelector(".name").firstChild.textContent,
        image: !!img, loaded: !!img && img.complete && img.naturalWidth > 0,
        letter: !!e.querySelector(".logo.blank") };
    });
  `;
  type Tile = {
    name: string;
    image: boolean;
    loaded: boolean;
    letter: boolean;
  };
  const withIcon = serve((req) =>
    new URL(req.url).pathname === "/favicon.ico"
      ? new Response(PNG, { headers: { "content-type": "image/png" } })
      : new Response("", { status: 404 })
  );
  const linked = serve((req) => {
    const path = new URL(req.url).pathname;
    return path === "/"
      ? new Response('<head><link rel="icon" href="/static/i.png"></head>', {
        headers: { "content-type": "text/html" },
      })
      : path === "/static/i.png"
      ? new Response(PNG, { headers: { "content-type": "image/png" } })
      : new Response("", { status: 404 });
  });
  const none = serve(() => new Response("", { status: 404 }));
  const elsewhere = serve(() =>
    new Response(PNG, { headers: { "content-type": "image/png" } })
  );
  const redirecting = serve((req) =>
    new URL(req.url).pathname === "/favicon.ico"
      ? new Response(null, {
        status: 302,
        headers: { location: `${elsewhere.origin}/favicon.ico` },
      })
      : new Response("", { status: 404 })
  );
  const servers = [withIcon, linked, none, elsewhere, redirecting];
  const engines: Array<[string, string]> = [
    ["QA Engine Icon", withIcon.origin],
    ["QA Engine Linked", linked.origin],
    ["QA Engine None", none.origin],
    ["QA Engine Redirect", redirecting.origin],
  ];
  try {
    const s = await start(bin, {
      prefs: {
        "browser.aboutwelcome.enabled": false,
        "hune.test.allowLocalIcons": true,
      },
    });
    try {
      await s.m.setContext("chrome");
      const added: string[] = await s.m.executeScript(
        `return (async () => {
          const { SearchService } = ChromeUtils.importESModule("moz-src:///toolkit/components/search/SearchService.sys.mjs");
          await SearchService.init();
          const out = [];
          for (const [name, origin] of arguments[0]) {
            const url = origin + "/search?q={searchTerms}";
            try {
              await SearchService.addUserEngine({ name, url, alias: "" });
              out.push("ok " + name);
            } catch (first) {
              try {
                await SearchService.addUserEngine(name, url, "");
                out.push("ok " + name);
              } catch (e) { out.push(name + ": " + first + " / " + e); }
            }
          }
          return out;
        })();`,
        [engines],
      );
      d.added = added;
      if (added.some((x) => !x.startsWith("ok "))) {
        f.push(finding(
          "engines-logos",
          "the check could not add its local engines",
          added.join("\n"),
          "visible bug",
          "hune/qa-onboarding.ts",
        ));
        return;
      }
      await openWelcome(s.m, "search");
      let tiles: Tile[] = [];
      for (let i = 0; i < 40; i++) {
        tiles = await s.m.executeScript(READ);
        const mine = tiles.filter((t) => t.name.startsWith("QA Engine"));
        const settled = mine.length === 4 &&
          mine.find((t) => t.name === "QA Engine Icon")?.loaded &&
          mine.find((t) => t.name === "QA Engine Linked")?.loaded;
        if (settled) break;
        await sleep(500);
      }
      // Let the two that have none finish too.
      await sleep(1500);
      tiles = await s.m.executeScript(READ);
      const tile = (n: string) => tiles.find((t) => t.name === n);
      d.tiles = tiles.filter((t) => t.name.startsWith("QA Engine"));
      d.hits = servers.map((x) => x.hits.length);
      await s.m.setContext("chrome");
      d.direct = await s.m.executeScript(
        `return (async () => {
          const { fetchEngineIcon } = ChromeUtils.importESModule("resource://hune-modules/HuneFirstRun.sys.mjs");
          try {
            const r = await fetchEngineIcon(arguments[0]);
            return { pref: Services.prefs.getBoolPref("hune.test.allowLocalIcons", null), result: r ? r.slice(0, 40) : r };
          } catch (e) { return { error: String(e) }; }
        })();`,
        [withIcon.origin],
      );
      await s.m.setContext("content");
      for (const n of ["QA Engine Icon", "QA Engine Linked"]) {
        if (!tile(n)?.loaded) {
          f.push(finding(
            "engines-logos",
            `${n} shows no logo`,
            JSON.stringify(tile(n) ?? null),
            "visible bug",
            "hune/chrome/modules/HuneFirstRun.sys.mjs",
          ));
        }
      }
      for (const n of ["QA Engine None", "QA Engine Redirect"]) {
        const t = tile(n);
        if (!t || t.image || !t.letter) {
          f.push(finding(
            "engines-logos",
            `${n} should show its letter, not an image`,
            JSON.stringify(t ?? null),
            "visible bug",
            "hune/chrome/modules/HuneFirstRun.sys.mjs",
          ));
        }
      }
      if (elsewhere.hits.length) {
        f.push(finding(
          "engines-logos",
          "a redirect to another server was followed",
          JSON.stringify(elsewhere.hits),
          "visible bug",
          "hune/chrome/modules/HuneFirstRun.sys.mjs",
        ));
      }
      const leaks = servers.flatMap((x) => x.hits).filter((h) =>
        h.referer !== null || h.cookie !== null
      );
      if (leaks.length) {
        f.push(finding(
          "engines-logos",
          "an icon request carried a cookie or a referrer",
          JSON.stringify(leaks),
          "visible bug",
          "hune/chrome/modules/HuneFirstRun.sys.mjs",
        ));
      }
      // Off the test allowance, this machine's own servers are not asked.
      const before = withIcon.hits.length;
      await s.m.setContext("chrome");
      const refused = await s.m.executeScript(
        `Services.prefs.setBoolPref("hune.test.allowLocalIcons", false);
         const { fetchEngineIcon } = ChromeUtils.importESModule("resource://hune-modules/HuneFirstRun.sys.mjs");
         return fetchEngineIcon(arguments[0]);`,
        [withIcon.origin],
      );
      d.refused = { result: refused, newHits: withIcon.hits.length - before };
      if (refused !== null || withIcon.hits.length !== before) {
        f.push(finding(
          "engines-logos",
          "a loopback site was asked for an icon without the test allowance",
          JSON.stringify(d.refused),
          "visible bug",
          "hune/chrome/modules/HuneImportCore.mjs",
        ));
      }
    } finally {
      await quit(s);
    }
  } finally {
    for (const x of servers) await x.close();
  }

  // The real internet: information only (a site may block a CI runner).
  const s = await start(bin, {
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "browser.search.region": "FR",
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
    await sleep(15_000);
    d.internet = await s.m.executeScript(READ);
  } catch (e) {
    d.internet = `not read: ${e}`;
  } finally {
    await quit(s);
  }
}

/**
 * The engines the pickers name show a mark, never a letter: every tile of the
 * welcome tour's search step has an image (no bare-letter tile), the common
 * engines use the packaged marks (no network, no remote settings), and the
 * address bar's own engine icons (the policy engines' IconURL) are not
 * letter tiles. Nothing is asked of the network here.
 */
export async function checkEnginesBrands(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const READ = `
    return [...document.querySelectorAll("#engines .engine")].map((e) => {
      const img = e.querySelector(".logo img");
      return { name: e.querySelector(".name").firstChild.textContent,
        src: img ? img.currentSrc || img.src : "",
        loaded: !!img && img.complete && img.naturalWidth > 0,
        w: img ? Math.round(img.getBoundingClientRect().width) : 0,
        letter: !!e.querySelector(".logo.blank") };
    });
  `;
  type Tile = {
    name: string;
    src: string;
    loaded: boolean;
    letter: boolean;
    w: number;
  };
  const PACKAGED = "chrome://hune-pages/content/engines/";
  const NEEDED = ["Brave Search", "Qwant", "Ecosia"];
  const s = await start(bin, {
    prefs: { "browser.aboutwelcome.enabled": false },
  });
  let base: string | undefined;
  try {
    await openWelcome(s.m, "search");
    let tiles: Tile[] = [];
    for (let i = 0; i < 40; i++) {
      tiles = await s.m.executeScript(READ);
      if (
        NEEDED.every((n) => tiles.some((t) => t.name === n)) &&
        tiles.every((t) => t.loaded || t.letter)
      ) break;
      await sleep(500);
    }
    await sleep(1500);
    tiles = await s.m.executeScript(READ);
    d.tiles = tiles;
    for (const n of NEEDED) {
      if (!tiles.some((t) => t.name === n)) {
        f.push(finding(
          "engines-brands",
          `${n} is missing from the search step`,
          JSON.stringify(tiles.map((t) => t.name)),
          "visible bug",
          "hune/policies/policies.json",
        ));
      }
    }
    for (const t of tiles) {
      const known =
        /^(Brave|Qwant|Ecosia|Startpage|DuckDuckGo|Google|Bing|Wikip|You\.com)/
          .test(t.name);
      if (known && t.w < 24) {
        f.push(finding(
          "engines-brands",
          `${t.name}'s mark is drawn at ${t.w}px, too small to read`,
          JSON.stringify(t),
          "visible bug",
          "hune/chrome/pages/welcome.css",
        ));
      }
      if (t.letter || !t.loaded || (known && !t.src.startsWith(PACKAGED))) {
        f.push(finding(
          "engines-brands",
          `${t.name} shows a letter or no packaged mark`,
          JSON.stringify(t),
          "visible bug",
          "hune/chrome/pages/engine-icons.js",
        ));
      }
    }
    await s.m.setContext("chrome");
    const icons: Record<string, string | null> = await s.m.executeScript(
      `return (async () => {
        const { SearchService } = ChromeUtils.importESModule("moz-src:///toolkit/components/search/SearchService.sys.mjs");
        await SearchService.init();
        const out = {};
        for (const e of await SearchService.getVisibleEngines()) {
          if (arguments[0].includes(e.name)) out[e.name] = (await e.getIconURL?.(32)) ?? null;
        }
        return out;
      })();`,
      [NEEDED],
    );
    d.icons = Object.fromEntries(
      Object.entries(icons).map(([k, v]) => [k, v?.slice(0, 60) ?? null]),
    );
    for (const n of NEEDED) {
      const url = icons[n];
      const body = url?.startsWith("data:image/svg+xml,")
        ? decodeURIComponent(url.slice("data:image/svg+xml,".length))
        : "";
      if (!url || /<text[\s>]/.test(body)) {
        f.push(finding(
          "engines-brands",
          `${n}'s address-bar icon is missing or a letter tile`,
          String(url).slice(0, 200),
          "visible bug",
          "hune/policies/policies.json",
        ));
      }
    }
    // The import step: a browser that has a packaged logo never shows the
    // generic globe or a letter (every browser Hune names has one; the letter is only for an unknown browser).
    base = await plant(s, {
      browsers: FOUR_BROWSERS,
      origins: ["http://127.0.0.1:9"],
      bookmarks: 3,
      history: 3,
      cookies: 1,
    });
    await openWelcome(s.m, "import");
    await poll(
      () =>
        s.m.executeScript(
          "return document.querySelectorAll('.browsers .browser').length;",
        ),
      (n: number) => n > 0,
      30,
    );
    await sleep(1500);
    const browsers: Array<
      {
        name: string;
        src: string;
        loaded: boolean;
        letter: boolean;
        svg: boolean;
        generic: boolean;
      }
    > = await s.m.executeScript(`
      return (async () => {
        // Windows' icon for any program: a program icon equal to it is the
        // globe-like stand-in, not the browser's logo.
        const pixels = (image) => {
          const c = document.createElement("canvas");
          c.width = c.height = 32;
          const x = c.getContext("2d");
          x.drawImage(image, 0, 0, 32, 32);
          return x.getImageData(0, 0, 32, 32).data.join();
        };
        let generic = "";
        try {
          const g = new Image();
          await new Promise((ok, no) => { g.onload = ok; g.onerror = no; g.src = "moz-icon://.exe?size=32"; });
          generic = pixels(g);
        } catch (_) { /* not Windows */ }
        return [...document.querySelectorAll(".browsers .browser")].map((b) => {
          const img = b.querySelector(".logo img");
          const loaded = !!img && img.complete && img.naturalWidth > 0;
          let same = false;
          try { same = loaded && !!generic && img.src.startsWith("moz-icon:") && pixels(img) === generic; } catch (_) { /* kept */ }
          return { name: b.querySelector(".name").textContent,
            src: img ? img.src : "",
            loaded,
            letter: !!b.querySelector(".logo .letter"),
            svg: !!b.querySelector(".logo svg"),
            generic: same };
        });
      })();
    `);
    d.browsers = browsers;
    const PACKAGED_BROWSERS = "chrome://hune-pages/content/browsers/";
    const WITH_LOGO =
      /^(Firefox|Chrome|Chromium|Edge|Zen|Brave|Opera|Vivaldi|LibreWolf|Waterfox|360)/;
    // The browser's own program icon (moz-icon of its .exe, read where it
    // is installed: Zen and Firefox on a PC that has them) is its real
    // logo, unless Windows gave its generic program icon instead.
    const ownProgram = (b: { name: string; src: string; generic: boolean }) => {
      const exe = b.name.split(/\s/)[0].toLowerCase();
      return !b.generic &&
        new RegExp(`^moz-icon:.*/${exe}\\.exe\\?`, "i").test(b.src);
    };
    for (const b of browsers) {
      const has = WITH_LOGO.test(b.name);
      if (
        b.svg || b.generic ||
        (has && (!b.loaded ||
          !(b.src.startsWith(PACKAGED_BROWSERS) || ownProgram(b)))) ||
        (!b.loaded && !b.letter)
      ) {
        f.push(finding(
          "engines-brands",
          `${b.name} shows a globe or no logo in the import step`,
          JSON.stringify(b),
          "visible bug",
          "hune/chrome/pages/import.js",
        ));
      }
    }
    if (!browsers.some((b) => /^Firefox/.test(b.name))) {
      f.push(finding(
        "engines-brands",
        "no browser tile to check in the import step",
        JSON.stringify(browsers),
        "visible bug",
        "hune/chrome/pages/import.js",
      ));
    }
  } finally {
    await unplant(s, base);
    await quit(s);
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
    // Two rows to begin with; add four (the six of the plan), the add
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
      set(rows[4], "Games");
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
      built.start !== 2 || built.max !== 6 || !built.addHidden ||
      built.afterRemove !== 5 || !built.addBack
    ) {
      f.push(finding(
        "onboarding-spaces",
        "the Spaces step does not add up to six rows, hide the add button at six, remove and add again",
        JSON.stringify(built),
        "visible bug",
        "hune/chrome/pages/welcome.js",
      ));
    }
    if (
      !picked.open || picked.colours !== 9 || picked.icons !== 16 ||
      !picked.closed || !picked.focusBack
    ) {
      f.push(finding(
        "onboarding-spaces",
        "the colour and icon picker does not open with 8 colours, a free one and 16 icons, then close with Escape giving the focus back",
        JSON.stringify(picked),
        "visible bug",
        "hune/chrome/pages/welcome.js",
      ));
    }
    // RC6 A6: entering the edit of a name moves no card, and the field's
    // ring is the space's colour. A7: a free colour on the third row.
    const edit = await m.executeScript(`
      const boxes = () => [...document.querySelectorAll("#spaces .sprow")].map((r) => {
        const b = r.getBoundingClientRect();
        return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)].join(",");
      });
      const row = document.querySelectorAll("#spaces .sprow")[0];
      const nameBox = () => { const b = row.querySelector(".spname").getBoundingClientRect(); return Math.round(b.left) + "," + Math.round(b.width); };
      const before = boxes();
      const nameBefore = nameBox();
      row.querySelector(".spedit").click();
      const after = boxes();
      const nameAfter = nameBox();
      const ring = getComputedStyle(row.querySelector(".spname")).boxShadow;
      const sp = getComputedStyle(row.querySelector(".spbadge")).backgroundColor;
      row.querySelector(".spname input").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      const third = document.querySelectorAll("#spaces .sprow")[2];
      third.querySelector(".spbadge").click();
      const free = document.querySelector(".splook .swatch.free input");
      const out = { before, after, nameBefore, nameAfter, ring, sp, free: !!free };
      if (free) {
        free.value = "#12ab9c";
        free.dispatchEvent(new Event("input", { bubbles: true }));
        out.freeBadge = getComputedStyle(third.querySelector(".spbadge")).backgroundColor;
      }
      document.querySelector(".splook")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      return out;
    `);
    d.edit = edit;
    if (
      JSON.stringify(edit.before) !== JSON.stringify(edit.after) ||
      edit.nameBefore !== edit.nameAfter || !String(edit.ring).includes(edit.sp)
    ) {
      f.push(finding(
        "onboarding-spaces",
        "A6: editing a space's name moves a card, resizes the name, or rings it in another colour than the space's",
        JSON.stringify(edit),
        "visible bug",
        "hune/chrome/pages/welcome.css",
      ));
    }
    if (!edit.free || edit.freeBadge !== "rgb(18, 171, 156)") {
      f.push(finding(
        "onboarding-spaces",
        "A7: no free colour in the picker, or the badge does not take it",
        JSON.stringify(edit),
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
        v.length === 5 && v.every((x) => x.name) && v[1].look?.icon === "leaf",
      40,
    );
    d.made = made;
    const names = made.map((x: { name: string }) => x.name);
    if (
      JSON.stringify(names) !==
        JSON.stringify([
          "Home base",
          "Deep work",
          "Reading",
          "Travel plans",
          "Games",
        ])
    ) {
      f.push(finding(
        "onboarding-spaces",
        "the spaces of the profile are not the ones of the step",
        JSON.stringify(made),
        "visible bug",
        "hune/chrome/modules/HuneFirstRun.sys.mjs",
      ));
    } else if (
      made[1].look?.color !== "teal" || made[1].look?.icon !== "leaf" ||
      made[2].look?.color !== "#12ab9c"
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
