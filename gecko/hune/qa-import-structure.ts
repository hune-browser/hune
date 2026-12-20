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
//
// Every browser profile here is made by hand (qa-onboarding.ts, plant);
// nothing is read from a real profile.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import { type Finding, finding, poll, quit, start } from "./qa-core.ts";
import { FIREFOX, openWelcome, plant, unplant } from "./qa-onboarding.ts";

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
