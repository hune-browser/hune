// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: what an import brings beyond the rows' counts.
//
//   import-autofill  #127: right after an import, the pages and sites have
//                    their frecency, and typing "m" in the address bar
//                    autofills the site visited most (typed visits), not
//                    another one starting with "m".
//   import-zen-spaces #171, #80: a Zen profile with spaces, a folder inside
//                    a folder, essentials and pinned tabs comes in as Hune
//                    spaces with their tabs (folders one level, collapsed);
//                    a Firefox profile not used for 200 days waits behind
//                    "Show all browsers", and Zen is chosen first.
//   import-chromium-tabs #171: a Chrome profile's session file (two
//                    windows, a pinned tab, a collapsed group, a tab and a
//                    window closed) brings exactly its open tabs, in order;
//                    an older session file, Tabs_ and Apps_ are not read;
//                    the temporary copies are gone after.
//   import-vivaldi-spaces #171: a Vivaldi profile with two workspaces, a
//                    stack, a pinned tab and a web panel comes in as two
//                    spaces with their tabs, a tab in no workspace in the
//                    current space.
//   import-opera-bookmarks #171: an Opera profile whose bookmarks are only
//                    in custom_root brings them, in order, not the trash.
//
// Every browser profile here is made by hand (qa-onboarding.ts, plant);
// nothing is read from a real profile.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import { type Finding, finding, poll, quit, start } from "./qa-core.ts";
import { FIREFOX, openWelcome, plant, unplant } from "./qa-onboarding.ts";
import {
  chromiumSession,
  chromiumSessionTabs,
  Snss,
  vivaldiPreferences,
  vivaldiSession,
  vivaldiSpacesTabs,
} from "./snss_fixture.ts";

type M = Awaited<ReturnType<typeof start>>["m"];

const ROWS = "return document.querySelectorAll('.what .srow').length;";
const SUMMARY =
  "return document.querySelector('.imp-summary')?.textContent ?? '';";

/** Ticks only the given rows of the import step, then imports. */
async function importOnly(m: M, kinds: string[] | null): Promise<string> {
  await poll(() => m.executeScript(ROWS), (n: number) => n > 0, 30);
  await m.executeScript(
    `const [kinds] = arguments;
     if (kinds) for (const input of document.querySelectorAll(".what input.check")) {
       const want = kinds.includes(input.value);
       if (input.checked !== want) input.click();
     }
     document.getElementById("next").click();`,
    [kinds],
  );
  return await poll(
    () => m.executeScript(SUMMARY),
    (t: string) => t.length > 0,
    120,
  );
}

const KEYS = `
  const [keys] = arguments;
  window.focus();
  const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
  if (!tip.beginInputTransactionForTests(window)) return false;
  for (const k of keys) {
    const e = new KeyboardEvent("", { key: k, code: "Key" + k.toUpperCase(), keyCode: k.toUpperCase().charCodeAt(0) });
    tip.keydown(e); tip.keyup(e);
  }
  return true;`;

/** Frecency of the planted pages and sites, read with Places (no content). */
const FRECENCY = `
  const [url, host] = arguments;
  return (async () => {
    const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
    const db = await PlacesUtils.promiseDBConnection();
    const one = async (sql, params) => {
      const rows = await db.execute(sql, params);
      return rows.length ? rows[0].getResultByIndex(0) : null;
    };
    return {
      pending: await one("SELECT count(*) FROM moz_places WHERE recalc_frecency = 1"),
      originsPending: await one("SELECT count(*) FROM moz_origins WHERE recalc_frecency = 1"),
      page: await one("SELECT frecency FROM moz_places WHERE url = :url", { url }),
      origin: await one("SELECT frecency FROM moz_origins WHERE host = :host", { host }),
      threshold: await PlacesUtils.metadata.get("origin_frecency_threshold", null),
      places: await one("SELECT count(*) FROM moz_places"),
    };
  })();`;

export async function checkImportAutofill(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(finding(
      "import-autofill",
      what,
      JSON.stringify(got).slice(0, 3000),
      "visible bug",
      "hune/chrome/pages/import.js",
    ));
  const s = await start(bin, {
    prefs: { "browser.aboutwelcome.enabled": false },
  });
  const { m } = s;
  let base: string | undefined;
  const MAIL = "https://mail.qa-autofill.example/inbox";
  try {
    // Both sites bookmarked (Thomas's "favourite"), only the mail one
    // typed day after day: the address bar ranks it by its frecency.
    base = await plant(s, {
      browsers: [FIREFOX],
      origins: [
        "https://maps.qa-other.example",
        "https://mail.qa-autofill.example",
      ],
      bookmarks: 4,
      history: 600,
      cookies: 0,
      visits: [
        { url: MAIL, count: 20, type: 2 },
        { url: "https://maps.qa-other.example/", count: 2, type: 1 },
      ],
    });
    await openWelcome(m, "import");
    d.summary = await importOnly(m, ["bookmarks", "history"]);
    // The tour moves on 0.7 s after an import and focuses its next step's
    // title: wait for that, or it takes the focus from the address bar
    // while "m" is typed (the first run of 2026-12-16, retried green).
    d.stepAfter = await poll(
      () =>
        m.executeScript(
          "return document.querySelector('.step:not([hidden])')?.dataset.step ?? '';",
        ),
      (step: string) => step !== "" && step !== "import",
      30,
    );
    await m.setContext("chrome");
    // The recompute runs in the background once the import is reported done.
    const fr = await poll(
      () => m.executeScript(FRECENCY, [MAIL, "mail.qa-autofill.example"]),
      (r: { pending: number; originsPending: number }) =>
        r.pending === 0 && r.originsPending === 0,
      60,
    ) as {
      pending: number;
      originsPending: number;
      page: number | null;
      origin: number | null;
      threshold: number | null;
      places: number;
    };
    d.frecency = fr;
    if (fr.pending !== 0 || fr.originsPending !== 0) {
      bad("frecency still waits to be computed after the import", fr);
    }
    if (!(Number(fr.page) > 0) || !(Number(fr.origin) > 0)) {
      bad("the imported page or its site has no frecency", fr);
    }
    // The address bar: "m" autofills the site visited most.
    // In a tab of its own, away from the tour's page.
    await m.executeScript(
      "gBrowser.selectedTab = gBrowser.addTrustedTab('about:blank'); return true;",
    );
    d.focused = await poll(
      () =>
        m.executeScript(
          "gURLBar.focus(); gURLBar.select(); return gURLBar.focused && gURLBar.value === '';",
        ),
      Boolean,
      10,
    );
    await m.executeScript(KEYS, [["m"]]);
    const typed = await poll(
      () =>
        m.executeScript(`
          return { value: gURLBar.value, start: gURLBar.selectionStart, end: gURLBar.selectionEnd,
            open: gURLBar.view.isOpen,
            first: gURLBar.view.visibleResults?.[0]?.payload?.url ?? null,
            autofill: !!gURLBar.view.visibleResults?.[0]?.autofill };`),
      (r: { value: string }) =>
        /^mail\.qa-autofill\.example/.test(r?.value ?? ""),
      10,
    ) as { value: string; first: string | null };
    d.typed = typed;
    if (!/^mail\.qa-autofill\.example/.test(typed?.value ?? "")) {
      bad('typing "m" does not autofill the site visited most (#127)', typed);
    }
    await m.executeScript(
      "gURLBar.handleRevert?.(); gURLBar.blur(); return true;",
    );
  } finally {
    await unplant(s, base);
    await quit(s);
  }
}

// zen-sessions.jsonlz4 the way Zen writes it (ZenSessionManager.sys.mjs and
// ZenFolders.mjs of zen-browser/desktop, read 2026-12-16), values made up.
const ZEN_SESSION = {
  lastCollected: 1,
  spaces: [
    { uuid: "{qa-home}", name: "QA Home", position: 1000 },
    { uuid: "{qa-work}", name: "QA Work", position: 2000 },
  ],
  folders: [
    { id: "qa-f1", name: "Dev", parentId: null, workspaceId: "{qa-work}" },
    { id: "qa-f2", name: "Deep", parentId: "qa-f1", workspaceId: "{qa-work}" },
  ],
  groups: [
    { id: "qa-f1", name: "Dev", pinned: true },
    { id: "qa-f2", name: "Deep", pinned: true },
  ],
  tabs: [
    ["https://essential.qa-zen.example/", {
      zenEssential: true,
      pinned: true,
      zenWorkspace: "{qa-home}",
    }],
    ["https://pinned.qa-zen.example/", {
      pinned: true,
      zenWorkspace: "{qa-work}",
    }],
    ["https://repo.qa-zen.example/", {
      pinned: true,
      zenWorkspace: "{qa-work}",
      groupId: "qa-f1",
    }],
    ["https://docs.qa-zen.example/", {
      pinned: true,
      zenWorkspace: "{qa-work}",
      groupId: "qa-f2",
    }],
    ["https://open.qa-zen.example/", { zenWorkspace: "{qa-home}" }],
  ].map(([url, more]) => ({
    entries: [{ url, title: String(url) }],
    index: 1,
    ...(more as Record<string, unknown>),
  })),
};

const TABS = `
  const store = JSON.parse(Services.prefs.getStringPref("hune.workspaces.v4.store", "{}"));
  const names = new Map((store.data ?? []).map(([id, ws]) => [id, ws?.name]));
  return [...gBrowser.tabs]
    .filter((t) => /qa-zen\\.example/.test(t.linkedBrowser.currentURI?.spec || t.getAttribute("label") || ""))
    .map((t) => ({
      url: t.linkedBrowser.currentURI?.spec,
      space: names.get(t.getAttribute("floorpWorkspaceId")) ?? null,
      pinned: t.pinned,
      folder: t.group?.label ?? null,
      collapsed: t.group ? t.group.collapsed : null,
    }));`;

export async function checkImportZenSpaces(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(finding(
      "import-zen-spaces",
      what,
      JSON.stringify(got).slice(0, 3000),
      "visible bug",
      "hune/chrome/pages/import.js",
    ));
  const s = await start(bin, {
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "hune.import.defaultBrowser": "zen",
    },
  });
  const { m } = s;
  let base: string | undefined;
  try {
    base = await plant(s, {
      browsers: [
        { ...FIREFOX, oldDays: 200 },
        { dir: "zen", profile: "Fixture", zenSession: ZEN_SESSION },
      ],
      origins: ["http://127.0.0.1:9"],
      bookmarks: 2,
      history: 10,
      cookies: 0,
    });
    await openWelcome(m, "import");
    await poll(() => m.executeScript(ROWS), (n: number) => n > 0, 30);
    const list = await m.executeScript(`
      return {
        tiles: [...document.querySelectorAll(".browsers .browser")].map((b) => ({
          key: b.dataset.key, checked: b.getAttribute("aria-checked"),
          sub: b.querySelector(".s")?.textContent ?? "",
          isDefault: b.dataset.default ?? null,
          tag: b.querySelector(".tag")?.textContent ?? null })),
        more: !!document.querySelector(".browsers .browser-more"),
        rows: [...document.querySelectorAll(".what input.check")].map((i) => [i.value, i.checked]),
      };`) as {
      tiles: Array<{
        key: string;
        checked: string;
        sub: string;
        isDefault: string | null;
        tag: string | null;
      }>;
      more: boolean;
      rows: Array<[string, boolean]>;
    };
    d.list = list;
    // Zen is named the default browser: its tile alone carries the tag,
    // and it is first and chosen.
    const tagged = list.tiles.filter((t) => t.isDefault === "true");
    d.defaultBrowser = tagged[0]?.key ?? null;
    if (
      tagged.length !== 1 || tagged[0].key !== "zen" ||
      tagged[0].tag !== "Default" ||
      list.tiles.some((t) => t.key !== "zen" && t.tag)
    ) {
      bad(
        "only the default browser's tile (Zen) carries the Default tag",
        list,
      );
    }
    if (list.tiles[0]?.key !== "zen" || list.tiles[0]?.checked !== "true") {
      bad("Zen, the default browser, is not first and chosen", list);
    }
    if (list.tiles.some((t) => t.key === "firefox") || !list.more) {
      bad(
        "a Firefox not used for 200 days is not behind Show all browsers",
        list,
      );
    }
    const rows = Object.fromEntries(list.rows);
    if (rows.spaces !== true || rows.tabs !== false) {
      bad(
        "Zen offers its spaces ticked, and the open tabs row unticked",
        list.rows,
      );
    }
    // "Show all browsers" brings the old Firefox back.
    if (list.more) {
      const after = await m.executeScript(`
        document.querySelector(".browsers .browser-more").click();
        return { keys: [...document.querySelectorAll(".browsers .browser")].map((b) => b.dataset.key),
          more: !!document.querySelector(".browsers .browser-more") };`) as {
        keys: string[];
        more: boolean;
      };
      d.showAll = after;
      if (!after.keys.includes("firefox") || after.more) {
        bad("Show all browsers does not bring the other browsers", after);
      }
      // The outline means "chosen" only. Zen, default and chosen: tag and
      // outline. Firefox chosen, Zen default: the outline moves to Firefox,
      // Zen keeps the tag alone, Firefox has no tag.
      const state = `
        const look = (k) => {
          const b = document.querySelector('.browsers .browser[data-key="' + k + '"]');
          return { checked: b.getAttribute("aria-checked"), tag: b.querySelector(".tag")?.textContent ?? null,
            shadow: getComputedStyle(b).boxShadow };
        };
        return { zen: look("zen"), firefox: look("firefox") };`;
      type Look = { checked: string; tag: string | null; shadow: string };
      type State = { zen: Look; firefox: Look };
      const first = await m.executeScript(state) as State;
      await m.executeScript(
        `document.querySelector('.browsers .browser[data-key="firefox"]').click(); return true;`,
      );
      // The box-shadow eases (--dur-fast): read it once it has settled.
      await new Promise((r) => setTimeout(r, 600));
      const second = await m.executeScript(state) as State;
      d.outline = { first, second };
      // A tile that is neither chosen nor default is the plain look.
      const plain = first.firefox.shadow;
      if (
        first.zen.checked !== "true" || first.zen.tag !== "Default" ||
        first.zen.shadow === plain || first.firefox.checked === "true" ||
        first.firefox.tag !== null
      ) {
        bad(
          "default and chosen: Zen has the outline and the tag, Firefox neither",
          first,
        );
      }
      if (
        second.firefox.checked !== "true" || second.firefox.tag !== null ||
        second.firefox.shadow === plain || second.zen.checked === "true" ||
        second.zen.tag !== "Default" || second.zen.shadow !== plain
      ) {
        bad(
          "Firefox chosen: it has the outline and no tag; Zen keeps the tag alone, no outline",
          second,
        );
      }
      await m.executeScript(
        `document.querySelector('.browsers .browser[data-key="zen"]')?.click(); return true;`,
      );
    }
    d.summary = await importOnly(m, null);
    await m.setContext("chrome");
    const tabs = await poll(
      () => m.executeScript(TABS),
      (t: unknown[]) => Array.isArray(t) && t.length >= 5,
      30,
    ) as Array<
      {
        url: string;
        space: string | null;
        pinned: boolean;
        folder: string | null;
        collapsed: boolean | null;
      }
    >;
    d.tabs = tabs;
    const by = (host: string) => tabs.find((t) => t.url?.includes(host));
    const want: Array<[string, string, boolean, string | null]> = [
      ["essential.qa-zen", "QA Home", true, null],
      ["open.qa-zen", "QA Home", false, null],
      ["pinned.qa-zen", "QA Work", true, null],
      ["repo.qa-zen", "QA Work", false, "Dev"],
      ["docs.qa-zen", "QA Work", false, "Dev"],
    ];
    for (const [host, space, pinned, folder] of want) {
      const t = by(host);
      if (
        !t || t.space !== space || t.pinned !== pinned || t.folder !== folder
      ) {
        bad(
          `${host}: not in ${space}${pinned ? ", pinned" : ""}${
            folder ? `, in folder ${folder}` : ""
          }`,
          t ?? null,
        );
      }
      if (folder && t && t.collapsed !== true) {
        bad(`${host}: its folder is not collapsed`, t);
      }
    }
    if (tabs.length !== 5) {
      bad("the Zen tabs came in more or fewer than once", tabs);
    }
  } finally {
    await unplant(s, base);
    await quit(s);
  }
}

// A profile of Chrome, or of another browser built on it (`vendor`, its
// folder and `preferences`), under the check's own LocalAppData (plant points it
// there): a Local State and a Bookmarks file holding one bookmark, so
// Firefox's Chrome migrator lists it (as visual.ts does: its
// GetBookmarksResource gives nothing for a file without bookmarks, and a
// profile with nothing to migrate is not listed), and its Sessions folder:
// the session of
// CA-01, an older session file, and newer Tabs_ and Apps_ files that must
// never be read.
const PLANT_CHROME = `
  const [base, files, vendor = ["Google", "Chrome"], preferences = {}] = arguments;
  return (async () => {
    const userData = PathUtils.join(base, "Local", ...vendor, "User Data");
    const dir = PathUtils.join(userData, "Default");
    await IOUtils.makeDirectory(PathUtils.join(dir, "Sessions"), { createAncestors: true });
    await IOUtils.writeJSON(PathUtils.join(userData, "Local State"), {
      profile: { info_cache: { Default: { name: "QA" } } },
    });
    await IOUtils.writeJSON(PathUtils.join(dir, "Bookmarks"), { version: 1, roots: {
      bookmark_bar: { type: "folder", name: "Bookmarks bar", children: [
        { type: "url", name: "QA", url: "https://bookmark.qa-other.example/" }] },
      other: { type: "folder", name: "Other", children: [] },
      synced: { type: "folder", name: "Mobile", children: [] } } });
    await IOUtils.writeJSON(PathUtils.join(dir, "Preferences"), preferences);
    for (const [name, bytes] of Object.entries(files)) {
      await IOUtils.write(PathUtils.join(dir, "Sessions", name), new Uint8Array(bytes));
    }
    // Firefox's migrators keep what they found the first time they were
    // asked (MigrationUtils' migrator instances, the Chrome migrator's
    // __sourceProfiles and user data path): the welcome tab Hune opens by
    // itself at a first start may ask before this Chrome exists.
    // A real Chrome is there before Hune starts; start the cache over.
    const { MigrationUtils } = ChromeUtils.importESModule(
      "moz-src:///browser/components/migration/MigrationUtils.sys.mjs");
    MigrationUtils.finishMigration();
    return true;
  })();
`;

const CHROMIUM_TABS = `
  return [...gBrowser.tabs]
    .filter((t) => /qa-chromium\\.example/.test(t.linkedBrowser.currentURI?.spec || t.getAttribute("label") || ""))
    .map((t) => ({
      url: t.linkedBrowser.currentURI?.spec,
      pinned: t.pinned,
      folder: t.group?.label ?? null,
      collapsed: t.group ? t.group.collapsed : null,
    }));`;

const COPIES = `
  return (async () => (await IOUtils.getChildren(PathUtils.tempDir))
    .map((p) => PathUtils.filename(p)).filter((n) => n.startsWith("hune-import-")))();`;

export async function checkImportChromiumTabs(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(finding(
      "import-chromium-tabs",
      what,
      JSON.stringify(got).slice(0, 3000),
      "visible bug",
      "hune/chrome/pages/import.js",
    ));
  const s = await start(bin, {
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "hune.import.defaultBrowser": "chrome",
    },
  });
  const { m } = s;
  let base: string | undefined;
  const other = (path: string) =>
    new Snss().windowType(1).tab(
      1,
      1,
      0,
      `https://${path}.qa-chromium.example/`,
    )
      .marker().bytes();
  try {
    base = await plant(s, {
      browsers: [],
      origins: ["http://127.0.0.1:9"],
      bookmarks: 0,
      history: 0,
      cookies: 0,
    });
    await m.executeScript(PLANT_CHROME, [base, {
      "Session_13300000000000002": [...chromiumSession()],
      "Session_13300000000000001": [...other("older-session")],
      "Tabs_13399999999999999": [...other("tabs-file")],
      "Apps_13399999999999999": [...other("apps-file")],
    }]);
    await openWelcome(m, "import");
    await poll(() => m.executeScript(ROWS), (n: number) => n > 0, 30);
    const list = await m.executeScript(`
      return {
        chosen: document.querySelector('.browsers .browser[aria-checked="true"]')?.dataset.key ?? null,
        tiles: [...document.querySelectorAll(".browsers .browser")].map((b) => b.dataset.key),
        rows: [...document.querySelectorAll(".what input.check")].map((i) => i.value),
        note: document.querySelector(".imp-caps")?.textContent ?? "",
      };`) as { chosen: string | null; rows: string[]; note: string };
    d.list = list;
    if (list.chosen !== "chrome" || !list.rows.includes("tabs")) {
      bad("Chrome with a session file does not offer its open tabs", list);
    }
    if (!/Tab group colours and saved groups are not kept\./.test(list.note)) {
      bad("the note does not say what Chrome's import leaves out", list);
    }
    await m.setContext("chrome");
    const before = await m.executeScript(COPIES) as string[];
    await m.setContext("content");
    d.summary = await importOnly(m, ["tabs"]);
    const row = await m.executeScript(`
      const r = document.querySelector('.what input.check[value="tabs"]')?.closest(".srow");
      return { state: r?.dataset.state ?? null, count: r?.dataset.count ?? null };`);
    d.row = row;
    await m.setContext("chrome");
    const tabs = await poll(
      () => m.executeScript(CHROMIUM_TABS),
      (t: unknown[]) => Array.isArray(t) && t.length >= 6,
      30,
    ) as Array<{
      url: string;
      pinned: boolean;
      folder: string | null;
      collapsed: boolean | null;
    }>;
    d.tabs = tabs;
    const want = chromiumSessionTabs().map((t) => ({
      url: t.url,
      pinned: t.pinned,
      folder: t.folder || null,
      collapsed: t.folder ? true : null,
    }));
    if (JSON.stringify(tabs) !== JSON.stringify(want)) {
      bad("the open Chrome tabs did not come in exactly, in order", {
        tabs,
        want,
      });
    }
    if (JSON.stringify(row) !== JSON.stringify({ state: "done", count: "6" })) {
      bad("the open tabs row does not say 6 tabs came in", row);
    }
    const leaked = tabs.filter((t) =>
      /older-session|tabs-file|apps-file/.test(t.url)
    );
    if (leaked.length) {
      bad("an older session, Tabs_ or Apps_ file was read", leaked);
    }
    const after = await m.executeScript(COPIES) as string[];
    const left = after.filter((n) => !before.includes(n));
    d.copiesLeft = left.length;
    if (left.length) bad("the temporary copies of the session are left", left);
  } finally {
    await unplant(s, base);
    await quit(s);
  }
}

export async function checkImportVivaldiSpaces(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  await importVivaldi(bin, d, f, false);
  // Vivaldi's list of workspaces gone once they were offered: the tabs still
  // come in, as the open tabs row brings them.
  await importVivaldi(bin, d, f, true);
}

async function importVivaldi(
  bin: string,
  details: Record<string, unknown>,
  f: Finding[],
  gone: boolean,
): Promise<void> {
  const d: Record<string, unknown> = {};
  details[gone ? "list gone" : "workspaces"] = d;
  const bad = (what: string, got: unknown) =>
    f.push(finding(
      "import-vivaldi-spaces",
      gone ? `list of workspaces gone: ${what}` : what,
      JSON.stringify(got).slice(0, 3000),
      "visible bug",
      "hune/chrome/pages/import.js",
    ));
  const s = await start(bin, {
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "hune.import.defaultBrowser": "vivaldi",
    },
  });
  const { m } = s;
  let base: string | undefined;
  try {
    base = await plant(s, {
      browsers: [],
      origins: ["http://127.0.0.1:9"],
      bookmarks: 0,
      history: 0,
      cookies: 0,
    });
    await m.executeScript(PLANT_CHROME, [
      base,
      { "Session_13300000000000001": [...vivaldiSession()] },
      ["Vivaldi"],
      vivaldiPreferences(),
    ]);
    await openWelcome(m, "import");
    await poll(() => m.executeScript(ROWS), (n: number) => n > 0, 30);
    const rows = await m.executeScript(
      `return [...document.querySelectorAll(".what input.check")].map((i) => [i.value, i.checked]);`,
    ) as Array<[string, boolean]>;
    d.rows = rows;
    const ticked = Object.fromEntries(rows);
    if (ticked.spaces !== true || ticked.tabs !== false) {
      bad(
        "Vivaldi offers its workspaces ticked, and the open tabs row unticked",
        rows,
      );
    }
    if (gone) {
      await m.executeScript(
        `return IOUtils.writeJSON(PathUtils.join(arguments[0], "Local", "Vivaldi", "User Data", "Default", "Preferences"), {}).then(() => true);`,
        [base],
      );
    }
    d.summary = await importOnly(m, ["spaces"]);
    d.count = await m.executeScript(
      `return document.querySelector('.what input.check[value="spaces"]')?.closest(".srow")?.dataset.count ?? null;`,
    );
    await m.setContext("chrome");
    const want = vivaldiSpacesTabs().map((t) => gone ? { ...t, space: "" } : t);
    if (d.count !== String(want.length)) {
      bad(`the row does not say ${want.length} tabs came in`, d.count);
    }
    const tabs = await poll(
      () => m.executeScript(TABS.replace("qa-zen", "qa-chromium")),
      (t: unknown[]) => Array.isArray(t) && t.length >= want.length,
      30,
    ) as Array<
      {
        url: string;
        space: string | null;
        pinned: boolean;
        folder: string | null;
      }
    >;
    d.tabs = tabs;
    const current = await m.executeScript(
      `const id = window.workspacesFuncs.getSelectedWorkspaceID();
       const store = JSON.parse(Services.prefs.getStringPref("hune.workspaces.v4.store", "{}"));
       return new Map(store.data ?? []).get(id)?.name ?? null;`,
    ) as string | null;
    d.current = current;
    const sorted = (list: string[][]) => JSON.stringify(list.sort());
    const got = tabs.map((
      t,
    ) => [t.url, t.space ?? "", String(t.pinned), t.folder ?? ""]);
    const expected = want.map((
      t,
    ) => [t.url, t.space || current!, String(t.pinned), t.folder]);
    if (sorted(got) !== sorted(expected)) {
      bad("the tabs did not come in, each in its space", {
        got,
        expected,
      });
    }
  } finally {
    await unplant(s, base);
    await quit(s);
  }
}

// An Opera profile made by hand: the bar, "other" and "mobile" empty (where
// Firefox's migrator looks), the bookmarks in custom_root as Opera keeps
// them, and one saved form value so that the migrator lists the browser.
const PLANT_OPERA = `
  const [base] = arguments;
  return (async () => {
    const dir = PathUtils.join(base, "Roaming", "Opera Software", "Opera Stable");
    await IOUtils.makeDirectory(dir, { createAncestors: true });
    await IOUtils.writeJSON(PathUtils.join(dir, "Local State"), { profile: { info_cache: {} } });
    const url = (name, host) => ({ type: "url", name, url: "https://" + host + ".qa-opera.example/" });
    const folder = (name, children) => ({ type: "folder", name, children });
    await IOUtils.writeJSON(PathUtils.join(dir, "Bookmarks"), { version: 1, roots: {
      bookmark_bar: folder("Bookmarks bar", []), other: folder("Other", []), synced: folder("Mobile", []),
      custom_root: {
        userRoot: folder("All bookmarks", [folder("QA Folder", [url("QA Nested", "nested")]), url("QA Top", "top"),
          { type: "url", name: "Opera page", url: "opera://settings/" }]),
        unsorted: folder("Unsorted", [url("QA Loose", "loose")]),
        speedDial: folder("Speed Dial", [url("QA Dial", "dial")]),
        trash: folder("Trash", [url("QA Deleted", "deleted")]),
      } } });
    const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
    file.initWithPath(PathUtils.join(dir, "Web Data"));
    const db = Services.storage.openUnsharedDatabase(file);
    db.executeSimpleSQL("CREATE TABLE autofill (name TEXT, value TEXT, count INTEGER, date_created INTEGER, date_last_used INTEGER)");
    db.executeSimpleSQL("INSERT INTO autofill VALUES ('qa-field', 'qa-value', 1, 1700000000, 1700000000)");
    db.close();
    const { MigrationUtils } = ChromeUtils.importESModule(
      "moz-src:///browser/components/migration/MigrationUtils.sys.mjs");
    MigrationUtils.finishMigration();
    return true;
  })();
`;

/** The "other bookmarks" as "title" or "folder/title", in order. */
const UNFILED = `
  return (async () => {
    const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
    const tree = await PlacesUtils.promiseBookmarksTree(PlacesUtils.bookmarks.unfiledGuid);
    const walk = (node, path) => (node.children ?? []).flatMap((c) =>
      c.uri ? [path + c.title] : walk(c, path + c.title + "/"));
    return walk(tree, "");
  })();`;

export async function checkImportOperaBookmarks(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(finding(
      "import-opera-bookmarks",
      what,
      JSON.stringify(got).slice(0, 3000),
      "visible bug",
      "hune/chrome/pages/import.js",
    ));
  const s = await start(bin, {
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "hune.import.defaultBrowser": "opera",
    },
  });
  const { m } = s;
  let base: string | undefined;
  try {
    base = await plant(s, {
      browsers: [],
      origins: ["http://127.0.0.1:9"],
      bookmarks: 0,
      history: 0,
      cookies: 0,
    });
    await m.executeScript(PLANT_OPERA, [base]);
    await openWelcome(m, "import");
    await poll(() => m.executeScript(ROWS), (n: number) => n > 0, 30);
    const list = await m.executeScript(`
      return {
        chosen: document.querySelector('.browsers .browser[aria-checked="true"]')?.dataset.key ?? null,
        rows: [...document.querySelectorAll(".what input.check")].map((i) => i.value),
      };`) as { chosen: string | null; rows: string[] };
    d.list = list;
    if (list.chosen !== "opera" || !list.rows.includes("bookmarks")) {
      bad("Opera with bookmarks outside the bar does not offer them", list);
      return;
    }
    d.summary = await importOnly(m, ["bookmarks"]);
    const row = await m.executeScript(
      `return document.querySelector('.what input.check[value="bookmarks"]')?.closest(".srow")?.dataset.state ?? null;`,
    );
    d.row = row;
    if (row !== "done") bad("the bookmarks row does not say done", row);
    await m.setContext("chrome");
    const got = await m.executeScript(UNFILED) as string[];
    d.bookmarks = got;
    const want = [
      "QA Folder/QA Nested",
      "QA Top",
      "QA Loose",
      "Speed Dial/QA Dial",
    ];
    if (JSON.stringify(got) !== JSON.stringify(want)) {
      bad("Opera's bookmarks did not come in, in order, without the trash", {
        got,
        want,
      });
    }
  } finally {
    await unplant(s, base);
    await quit(s);
  }
}
