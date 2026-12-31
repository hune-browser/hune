// SPDX-License-Identifier: MPL-2.0
//
// Phase "import" of hune/autotest.ts (docs/autotest.md): a COPY of a real
// browser profile (Zen, Firefox, or a Chromium browser), made with an allow
// list (autotest-core.ts copyAllowed: no passwords, no form data, no caches,
// no lock files), is imported into a fresh Hune profile through the welcome
// tour's import step, the user's path. Then bookmarks, history, cookies,
// open tabs, extensions offered and favicon coverage are counted on both
// sides. Only counts go into the result: never a URL, a title, a cookie
// value or a password. The copy is deleted at the end.
//
//   deno run -A hune/autotest-import.ts --bin <Hune folder> --out <dir>
//       --work <temporary folder> [--source <profile dir> --family gecko|chromium
//       --browser zen|firefox|chrome|edge|brave] [--quick] [--quiet]
//
// Without --source, every Zen, Firefox, Chrome, Edge and Brave profile of
// this user is found (the default profile of each) and imported in turn.

import * as path from "@std/path";
import { arg, type Session } from "./qa-core.ts";
import {
  chrome,
  close,
  exec,
  now,
  open,
  type PhaseOptions,
  Recorder,
  runPhase,
  shot,
  sleep,
  writePhase,
} from "./autotest-browser.ts";
import {
  compareCounts,
  copyAllowed,
  countChromiumBookmarks,
  type CountRow,
  type Counts,
  type IconCounts,
  iconNote,
  parseProfilesIni,
  pickProfile,
  type ProfileFamily,
  redact,
  unusedProfile,
} from "./autotest-core.ts";

export interface Source {
  browser: string;
  /** Name of its tile in the import step. */
  tile: string;
  family: ProfileFamily;
  profile: string;
  /** Where the browser keeps its profiles, under AppData (Gecko) or LocalAppData. */
  layout: string;
}

const GECKO_BROWSERS = [
  { browser: "zen", tile: "Zen", layout: "zen" },
  { browser: "firefox", tile: "Firefox", layout: "Mozilla/Firefox" },
];
const CHROMIUM_BROWSERS = [
  { browser: "chrome", tile: "Chrome", layout: "Google/Chrome/User Data" },
  { browser: "edge", tile: "Edge", layout: "Microsoft/Edge/User Data" },
  {
    browser: "brave",
    tile: "Brave",
    layout: "BraveSoftware/Brave-Browser/User Data",
  },
];

function exists(p: string): boolean {
  try {
    Deno.statSync(p);
    return true;
  } catch {
    return false;
  }
}

/** This user's browser profiles, read only (profiles.ini, folder names). */
export function detectSources(
  env: (k: string) => string | undefined = (k) => Deno.env.get(k),
): Source[] {
  const out: Source[] = [];
  const roaming = env("APPDATA");
  const local = env("LOCALAPPDATA");
  for (const b of GECKO_BROWSERS) {
    if (!roaming) break;
    const root = path.join(roaming, ...b.layout.split("/"));
    const ini = path.join(root, "profiles.ini");
    if (!exists(ini)) continue;
    const p = pickProfile(parseProfilesIni(Deno.readTextFileSync(ini), root));
    if (p && exists(p.path)) {
      out.push({ ...b, family: "gecko", profile: p.path });
    }
  }
  for (const b of CHROMIUM_BROWSERS) {
    if (!local) break;
    const p = path.join(local, ...b.layout.split("/"), "Default");
    if (exists(path.join(p, "History")) || exists(path.join(p, "Bookmarks"))) {
      out.push({ ...b, family: "chromium", profile: p });
    }
  }
  return out;
}

/** Copies the allowed files of a profile; counts of copied and skipped files. */
export function copyProfile(
  from: string,
  to: string,
  family: ProfileFamily,
): { copied: number; skipped: number; failed: number } {
  let copied = 0, skipped = 0, failed = 0;
  const walk = (rel: string, depth: number) => {
    let entries: Deno.DirEntry[];
    try {
      entries = [...Deno.readDirSync(path.join(from, rel))];
    } catch {
      failed++;
      return;
    }
    for (const e of entries) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isSymlink) {
        skipped++;
      } else if (e.isDirectory) {
        if (depth < 5) walk(r, depth + 1);
      } else if (copyAllowed(r, family)) {
        try {
          Deno.mkdirSync(path.join(to, path.dirname(r)), { recursive: true });
          Deno.copyFileSync(path.join(from, r), path.join(to, r));
          copied++;
        } catch {
          failed++;
        }
      } else skipped++;
    }
  };
  walk("", 0);
  return { copied, skipped, failed };
}

/**
 * Lays the copy out the way the browser does, under a fake AppData: a
 * profiles.ini of one profile (Gecko), or a minimal `Local State` without
 * any key (Chromium).
 */
export function layOut(src: Source, copyRoot: string): string {
  if (src.family === "gecko") {
    const root = path.join(copyRoot, "Roaming", ...src.layout.split("/"));
    const dir = path.join(root, "Profiles", "autotest.copy");
    Deno.mkdirSync(dir, { recursive: true });
    Deno.writeTextFileSync(
      path.join(root, "profiles.ini"),
      "[Profile0]\nName=Autotest\nIsRelative=1\nPath=Profiles/autotest.copy\nDefault=1\n",
    );
    return dir;
  }
  const root = path.join(copyRoot, "Local", ...src.layout.split("/"));
  const dir = path.join(root, "Default");
  Deno.mkdirSync(dir, { recursive: true });
  Deno.writeTextFileSync(
    path.join(root, "Local State"),
    JSON.stringify({
      profile: { info_cache: { Default: { name: "Autotest" } } },
    }),
  );
  return dir;
}

/** Points the session's AppData and LocalAppData at the copy. */
export const REDIRECT = `
  const [base] = arguments;
  for (const [key, sub] of [["AppData", "Roaming"], ["LocalAppData", "Local"]]) {
    const dir = PathUtils.join(base, sub);
    await IOUtils.makeDirectory(dir, { createAncestors: true });
    const f = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
    f.initWithPath(dir);
    try { Services.dirsvc.undefine(key); } catch (_) {}
    Services.dirsvc.set(key, f);
  }
  return true;
`;

/** Counts of the copied profile, read with the storage service (no content returned). */
const SOURCE_COUNTS = `
  const [dir, family] = arguments;
  const open = (name) => {
    const f = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
    f.initWithPath(PathUtils.join(dir, ...name.split("/")));
    if (!f.exists()) return null;
    return Services.storage.openUnsharedDatabase(f);
  };
  const one = (conn, sql) => {
    if (!conn) return null;
    try { const st = conn.createStatement(sql); try { return st.executeStep() ? st.getInt64(0) : null; } finally { st.finalize(); } }
    catch (e) { out.sqlErrors.push(String(e?.message ?? e).slice(0, 200)); return null; }
  };
  const since = (Date.now() - 90 * 86400000) * 1000;
  // SQL errors kept for the report (messages only, never rows).
  const out = { sqlErrors: [] };
  if (family === "gecko") {
    const places = open("places.sqlite");
    if (places) {
      try { places.executeSimpleSQL("ATTACH DATABASE '" + PathUtils.join(dir, "favicons.sqlite").replaceAll("'", "''") + "' AS fav"); } catch (_) {}
      // As the import reads them (HuneImportCore geckoBookmarkTree): the
      // web and file bookmarks filed under the toolbar, the menu and the
      // other bookmarks, at any depth; an address filed twice counts twice.
      const UNDER = "WITH RECURSIVE under(id) AS (SELECT id FROM moz_bookmarks WHERE guid IN ('toolbar_____', 'menu________', 'unfiled_____') UNION ALL SELECT c.id FROM moz_bookmarks c JOIN under u ON c.parent = u.id WHERE c.type = 2) ";
      const BM = "FROM moz_bookmarks b JOIN moz_places h ON h.id = b.fk WHERE b.type = 1 AND b.parent IN (SELECT id FROM under) AND (h.url LIKE 'http:%' OR h.url LIKE 'https:%' OR h.url LIKE 'ftp:%' OR h.url LIKE 'file:%')";
      out.bookmarks = one(places, UNDER + "SELECT count(*) " + BM);
      // A page's own icon, or its site's root icon (/favicon.ico), which has
      // no moz_pages_w_icons row.
      out.favicons = one(places, UNDER + "SELECT count(*) " + BM + " AND (EXISTS (SELECT 1 FROM fav.moz_pages_w_icons pw WHERE pw.page_url = h.url)" +
        " OR EXISTS (SELECT 1 FROM moz_origins o JOIN fav.moz_icons i ON i.root = 1 AND i.icon_url = o.prefix || o.host || '/favicon.ico' WHERE o.id = h.origin_id))");
      // The same, as the copy counts them (HuneImportIcons.copyFromSource):
      // each web page once.
      out.faviconPages = one(places, UNDER + "SELECT count(DISTINCT h.url) " + BM + " AND (h.url LIKE 'http:%' OR h.url LIKE 'https:%') AND (EXISTS (SELECT 1 FROM fav.moz_pages_w_icons pw WHERE pw.page_url = h.url)" +
        " OR EXISTS (SELECT 1 FROM moz_origins o JOIN fav.moz_icons i ON i.root = 1 AND i.icon_url = o.prefix || o.host || '/favicon.ico' WHERE o.id = h.origin_id))");
      out.history = one(places, "SELECT count(DISTINCT place_id) FROM moz_historyvisits");
      out.history90 = one(places, "SELECT count(DISTINCT place_id) FROM moz_historyvisits WHERE visit_date > " + since);
      places.close();
    }
    const cookies = open("cookies.sqlite");
    out.cookies = one(cookies, "SELECT count(*) FROM moz_cookies WHERE expiry > " + Math.floor(Date.now() / 1000));
    cookies?.close();
    // As the import counts them (import.js sessionTabs): the newest of the
    // Firefox session snapshots, Zen's own file merged in, web pages only.
    out.tabs = null;
    try {
      const firstRun = ChromeUtils.importESModule("resource://hune-modules/HuneFirstRun.sys.mjs");
      const read = (parts) => IOUtils.readJSON(PathUtils.join(dir, ...parts), { decompress: true }).catch(() => null);
      const firefox = (await Promise.all([
        ["sessionstore-backups", "recovery.jsonlz4"],
        ["sessionstore.jsonlz4"],
        ["sessionstore-backups", "previous.jsonlz4"],
      ].map(read))).filter(Boolean);
      const zen = await read(["zen-sessions.jsonlz4"]);
      if (firefox.length || zen) out.tabs = firstRun.tabsFromSessions({ firefox, zen }, firstRun.MAX_TABS).length;
    } catch (_) {}
    // The extensions the step can tick: every one the profile lists
    // (disabled ones included, offered unticked) but those already in Hune.
    try {
      const core = ChromeUtils.importESModule("resource://hune-modules/HuneImportCore.mjs");
      const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
      const have = new Set((await AddonManager.getAllAddons()).map((a) => a.id));
      out.extensions = core.firefoxExtensionList(await IOUtils.readUTF8(PathUtils.join(dir, "extensions.json")))
        .filter((e) => !have.has(e.id)).length;
    } catch (_) { out.extensions = null; }
  } else {
    const history = open("History");
    out.history = one(history, "SELECT count(*) FROM urls WHERE visit_count > 0");
    // Chromium's times: microseconds since 1601.
    const chromeSince = (Date.now() + 11644473600000 - 90 * 86400000) * 1000;
    out.history90 = one(history, "SELECT count(*) FROM urls WHERE last_visit_time > " + chromeSince);
    history?.close();
    const cookies = open("Network/Cookies") ?? open("Cookies");
    out.cookies = one(cookies, "SELECT count(*) FROM cookies");
    cookies?.close();
    out.tabs = null;
    try { out.extensions = (await IOUtils.getChildren(PathUtils.join(dir, "Extensions"))).length; }
    catch (_) { out.extensions = 0; }
  }
  return out;
`;

/** Counts of Hune's own profile after the import. */
const HUNE_COUNTS = `
  const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
  const db = await PlacesUtils.promiseDBConnection();
  // SQL errors kept for the report (messages only, never rows).
  const sqlErrors = [];
  const one = async (sql) => { try { const r = await db.execute(sql); return r[0].getResultByIndex(0); } catch (e) { sqlErrors.push(String(e?.message ?? e).slice(0, 200)); return null; } };
  const BM = "FROM moz_bookmarks b JOIN moz_places h ON h.id = b.fk WHERE b.type = 1 AND substr(h.url, 1, 6) <> 'place:' AND b.parent NOT IN (SELECT id FROM moz_bookmarks WHERE parent = (SELECT id FROM moz_bookmarks WHERE guid = 'tags________'))";
  const since = (Date.now() - 90 * 86400000) * 1000;
  let tabs = 0;
  for (const w of Services.wm.getEnumerator("navigator:browser")) tabs += w.gBrowser.tabs.length;
  // As the product reads them: the page's icon or its site's root icon.
  let favicons = null;
  let icons = null;
  try {
    const rows = await db.execute("SELECT h.url " + BM);
    const urls = rows.map((r) => r.getResultByIndex(0));
    favicons = 0;
    const missing = [];
    for (let i = 0; i < urls.length; i += 50) {
      const part = urls.slice(i, i + 50);
      const got = await Promise.all(part.map(async (u) => {
        try { return !!(await PlacesUtils.favicons.getFaviconForPage(Services.io.newURI(u))); }
        catch (_) { return false; }
      }));
      favicons += got.filter(Boolean).length;
      missing.push(...part.filter((_, k) => !got[k]));
    }
    // Why the others have none, in counts only (iconBreakdown): a bookmark
    // the pass may not ask for (not a public web site), or one of a site
    // the pass asked and that gave no icon, against one the pass missed.
    try {
      const core = ChromeUtils.importESModule("resource://hune-modules/HuneImportCore.mjs");
      const { HuneImportIcons } = ChromeUtils.importESModule("resource://hune-modules/HuneImportIcons.sys.mjs");
      const targets = core.iconTargets(missing, { allowLocal: Services.prefs.getBoolPref(core.ALLOW_LOCAL_ICONS_PREF, false) });
      // Per site: "found", "pending", or why none (core.ICON_FAILURES:
      // "noIcon" answered with none, "timeout", "error"). An unknown state
      // counts as an error, never as "no icon".
      const sites = HuneImportIcons.sites();
      const kind = (s) => s === "found" || s === "pending" || core.ICON_FAILURES.includes(s) ? s : "error";
      const pages = { found: 0, noIcon: 0, timeout: 0, error: 0, pending: 0, none: 0 };
      for (const t of targets) pages[t.origin in sites ? kind(sites[t.origin]) : "none"] += t.pages.length;
      const perSite = { found: 0, noIcon: 0, timeout: 0, error: 0, pending: 0 };
      for (const s of Object.values(sites)) perSite[kind(s)]++;
      const askable = targets.reduce((n, t) => n + t.pages.length, 0);
      const pass = HuneImportIcons.state();
      icons = { missing: missing.length, notAskable: missing.length - askable,
        ofNoIconSites: pages.noIcon, ofUnansweredSites: pages.timeout + pages.error,
        ofFoundSites: pages.found, ofPendingSites: pages.pending, notInPass: pages.none,
        sites: { total: pass.total, ...perSite }, running: pass.running, runs: pass.runs };
    } catch (e) { sqlErrors.push("icons: " + String(e?.message ?? e).slice(0, 200)); }
  } catch (e) { sqlErrors.push("favicons: " + String(e?.message ?? e).slice(0, 200)); }
  return {
    bookmarks: await one("SELECT count(*) " + BM),
    favicons,
    icons,
    history: await one("SELECT count(DISTINCT place_id) FROM moz_historyvisits"),
    history90: await one("SELECT count(DISTINCT place_id) FROM moz_historyvisits WHERE visit_date > " + since),
    cookies: Services.cookies.cookies.length,
    tabs,
    sqlErrors,
  };
`;

/** Whether the import's icon pass has run and ended. */
const ICON_PASS_OVER = `
  const { HuneImportIcons } = ChromeUtils.importESModule("resource://hune-modules/HuneImportIcons.sys.mjs");
  const s = HuneImportIcons.state();
  return s.runs > 0 && !s.running;
`;

/** Starts the import from the welcome tour's step: the user's path. */
export const RUN_IMPORT = `
  const [tile, allHistory] = arguments;
  const wait = (t) => new Promise((r) => setTimeout(r, t));
  const tiles = [...document.querySelectorAll(".browsers .browser")];
  const b = tiles.find((x) => (x.querySelector(".name")?.textContent ?? "").trim() === tile);
  if (!b) return { error: "no tile", tiles: tiles.length };
  b.click();
  await wait(800);
  for (const input of document.querySelectorAll(".what input.check")) {
    const want = ["bookmarks", "history", "tabs", "cookies", "icons"].includes(input.value);
    if (input.checked !== want) input.click();
  }
  let range = document.querySelector(".history-days")?.value ?? null;
  if (allHistory && range && range !== "all") {
    const button = document.querySelector(".history-days > .select");
    const key = (k) => button?.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
    key("ArrowDown"); await wait(150); key("End"); await wait(150); key("Enter"); await wait(300);
    range = document.querySelector(".history-days")?.value ?? range;
  }
  const kinds = [...document.querySelectorAll(".what input.check:checked")].map((i) => i.value);
  document.getElementById("next").click();
  return { kinds, range };
`;

export const IMPORT_STATE = `
  return { summary: document.querySelector(".imp-summary")?.textContent ?? "",
    rows: [...document.querySelectorAll(".what .srow")].map((r) => ({ kind: r.querySelector("input")?.value, state: r.dataset.state ?? "" })),
    // One per extension: the page may draw the list more than once.
    extensionsOffered: new Set([...document.querySelectorAll(".imp-ext-list li.imp-ext-item")].map((li) => li.dataset.key)).size,
    extensionItems: document.querySelectorAll(".imp-ext-list li").length,
    // Icons given from the source's own icon database (counts only).
    iconsCopied: Number(document.querySelector(".imp-icons")?.dataset.copied ?? NaN),
    iconsCopyFailed: Number(document.querySelector(".imp-icons")?.dataset.copyFailed ?? NaN),
    // Greyed rows (already in Hune, no version for Hune) keep a disabled box.
    extensionsTickable: new Set([...document.querySelectorAll(".imp-ext-list li.imp-ext-item")]
      .filter((li) => li.querySelector("input[type=checkbox]:not(:disabled)")).map((li) => li.dataset.key)).size };
`;

async function importOne(
  o: PhaseOptions,
  src: Source,
  work: string,
  rec: Recorder,
): Promise<Record<string, unknown>> {
  const copyRoot = path.join(work, `import-${src.browser}`);
  const result: Record<string, unknown> = {
    browser: src.browser,
    family: src.family,
  };
  try {
    const dir = layOut(src, copyRoot);
    result.copy = copyProfile(src.profile, dir, src.family);
    let s: Session | null = null;
    try {
      s = await open(o);
      const { m } = s;
      await chrome(m, REDIRECT, [copyRoot]);
      const source: Counts = await chrome(m, SOURCE_COUNTS, [dir, src.family]);
      if (src.family === "chromium") {
        try {
          source.bookmarks = countChromiumBookmarks(
            JSON.parse(Deno.readTextFileSync(path.join(dir, "Bookmarks"))),
          );
        } catch {
          source.bookmarks = null;
        }
        source.favicons = null;
      }
      if (unusedProfile(source)) {
        result.skipped =
          `the ${src.browser} profile has no bookmark, history or tab: nothing to import`;
        return result;
      }
      const before = await chrome<{ tabs: number }>(m, HUNE_COUNTS);
      await m.setContext("chrome");
      const since = await now(m);
      await chrome(
        m,
        "gBrowser.selectedTab = gBrowser.addTrustedTab('about:welcome?step=import'); return true;",
      );
      const handles: string[] = await m.send("WebDriver:GetWindowHandles");
      await m.send("WebDriver:SwitchToWindow", {
        handle: handles[handles.length - 1],
      });
      await m.setContext("content");
      let tiles = 0;
      for (let i = 0; i < 120 && !tiles; i++) {
        await sleep(500);
        try {
          tiles = await exec(
            m,
            "return document.querySelectorAll('.browsers .browser').length;",
          );
        } catch { /* loading */ }
      }
      if (!tiles) {
        rec.add(
          "import",
          `the import step finds no browser in the ${src.browser} copy`,
          "blocks daily use",
        );
        return result;
      }
      const started = Date.now();
      const run = await exec(m, RUN_IMPORT, [src.tile, !o.quick]);
      result.run = run;
      if (run?.error) {
        rec.add(
          "import",
          `the import step has no ${src.tile} tile`,
          "visible bug",
          { error: JSON.stringify(run) },
        );
        return result;
      }
      let state: {
        summary: string;
        rows: { kind: string; state: string }[];
        extensionsOffered: number;
        extensionsTickable: number;
      } | null = null;
      for (let i = 0; i < 1800; i++) {
        await sleep(1000);
        try {
          await m.setContext("content");
          state = await exec(m, IMPORT_STATE);
        } catch { /* the step may redraw */ }
        if (state?.summary) break;
      }
      result.importSeconds = Math.round((Date.now() - started) / 1000);
      result.rowStates = state?.rows ?? [];
      result.extensionItems = (state as { extensionItems?: number } | null)
        ?.extensionItems ?? null;
      const icons = state as
        | { iconsCopied?: number; iconsCopyFailed?: number }
        | null;
      result.iconsCopied = Number.isFinite(icons?.iconsCopied)
        ? icons?.iconsCopied
        : null;
      result.iconsCopyFailed = Number.isFinite(icons?.iconsCopyFailed)
        ? icons?.iconsCopyFailed
        : null;
      await shot(m, path.join(o.out, "shots"), `import-${src.browser}`);
      if (!state?.summary) {
        rec.add(
          "import",
          `the ${src.browser} import never finishes (30 min)`,
          "blocks daily use",
        );
      }
      for (const r of state?.rows ?? []) {
        if (r.state === "failed") {
          rec.add(
            "import",
            `the ${src.browser} import fails for ${r.kind}`,
            "visible bug",
          );
        }
      }
      // Icons are fetched as part of the import (RC6 A3): until the pass
      // ends, not a fixed time (a site still pending is not excused).
      const passEnd = Date.now() + (o.quick ? 60_000 : 240_000);
      do {
        await sleep(5000);
      } while (
        Date.now() < passEnd &&
        !(await chrome<boolean>(m, ICON_PASS_OVER).catch(() => false))
      );
      const after: Counts & { tabs: number; icons?: IconCounts | null } =
        await chrome(m, HUNE_COUNTS);
      result.icons = after.icons ?? null;
      result.sourceIcons = source.favicons ?? null;
      if (after.icons) {
        rec.note(`${src.browser} icons: ${iconNote(after.icons)}`);
      }
      result.sqlErrors = {
        source: (source as { sqlErrors?: string[] }).sqlErrors ?? [],
        hune: (after as { sqlErrors?: string[] }).sqlErrors ?? [],
      };
      const hune: Counts = {
        ...after,
        iconsCopied: (result.iconsCopied as number | null | undefined) ?? null,
        tabs: Math.max(0, after.tabs - before.tabs - 1),
        // Firefox family: the rows that can be ticked, as the source side
        // counts them. Chromium: every row (one per extension folder).
        extensions: (src.family === "gecko"
          ? state?.extensionsTickable
          : state?.extensionsOffered) ?? null,
      };
      const allHistory = run?.range === "all";
      const rows: CountRow[] = compareCounts(
        { ...source, history90: allHistory ? null : source.history90 },
        hune,
      );
      result.rows = rows;
      result.historyRange = run?.range ?? null;
      for (
        const r of rows.filter((r) =>
          r.verdict !== "ok" && r.verdict !== "n/a"
        )
      ) {
        rec.add(
          "import",
          r.kind === "favicons"
            ? `${src.browser} import: ${r.hune} of the ${r.source} bookmarks that can have an icon have one`
            : r.kind === "sourceIcons"
            ? `${src.browser} import: the source's own icons were copied to ${r.hune} of its ${r.source} pages`
            : r.kind === "iconSites"
            ? `${src.browser} import: ${
              (r.source ?? 0) - (r.hune ?? 0)
            } of the ${r.source} sites asked for an icon did not answer (timeout or error)`
            : `${src.browser} import: ${r.kind} ${
              r.verdict === "low" ? "below" : "above"
            } the source (${r.hune} of ${r.source})`,
          // Favicons too: what the source holds is copied, and only proven
          // "no icon" is excused (iconsExcused); sites that did not answer
          // have their own count (iconSites).
          "visible bug",
        );
      }
      await rec.after(m, `import ${src.browser}`, since, { layout: false });
      for (const f of rec.findings) {
        f.what = redact(f.what);
        if (f.error) f.error = redact(f.error);
      }
    } finally {
      if (s) await close(s);
    }
  } catch (e) {
    rec.add(
      "import",
      `the ${src.browser} import could not run`,
      "visible bug",
      {
        error: redact(e instanceof Error ? e.message : String(e)),
      },
    );
  } finally {
    try {
      Deno.removeSync(copyRoot, { recursive: true });
      result.copyDeleted = true;
    } catch {
      result.copyDeleted = false;
    }
  }
  return result;
}

export async function runImport(o: PhaseOptions): Promise<void> {
  const t0 = Date.now();
  const work = path.resolve(arg("--work", path.join(o.out, "work")));
  const rec = new Recorder("import");
  const given = arg("--source", "");
  const sources: Source[] = given
    ? [{
      browser: arg("--browser", "zen"),
      tile: arg("--browser", "zen").replace(/^./, (c) => c.toUpperCase()),
      family: arg("--family", "gecko") as ProfileFamily,
      profile: path.resolve(given),
      layout: arg("--family", "gecko") === "gecko"
        ? (arg("--browser", "zen") === "firefox" ? "Mozilla/Firefox" : "zen")
        : (CHROMIUM_BROWSERS.find((b) =>
          b.browser === arg("--browser", "chrome")
        )?.layout ??
          "Google/Chrome/User Data"),
    }]
    : detectSources();
  const picked = o.quick ? sources.slice(0, 1) : sources;
  const results: Record<string, unknown>[] = [];
  const save = (skipped?: string) =>
    writePhase(o.out, {
      phase: "import",
      ok: !rec.failed(),
      ...(skipped ? { skipped } : {}),
      seconds: (Date.now() - t0) / 1000,
      findings: rec.findings,
      metrics: {
        sources: picked.map((s) => s.browser),
        results,
        rows: results.flatMap((r) =>
          ((r.rows as CountRow[]) ?? []).map((x) => ({
            browser: r.browser,
            kind: x.kind,
            source: x.source,
            hune: x.hune,
            ratio: x.ratio,
            verdict: x.verdict,
          }))
        ),
      },
      notes: rec.notes(),
    });
  if (!picked.length) {
    save("no Zen, Firefox or Chromium profile found for this user");
    return;
  }
  for (const src of picked) {
    results.push(await importOne(o, src, work, rec));
    save();
  }
  save();
}

if (import.meta.main) await runPhase("import", runImport);
