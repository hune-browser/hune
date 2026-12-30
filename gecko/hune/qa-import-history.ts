// SPDX-License-Identifier: MPL-2.0
//
// Chromium history import, end to end (#76): a Chromium profile built by hand
// (never from a real browser) in three database states, imported headless
// through the welcome tour's import step, then the visits that landed in
// Hune's history counted. Only counts are printed.
//
//   deno run -A hune/qa-import-history.ts --bin <Hune folder> [--case journal|wal|locked]
//
// The fixture builder (`buildHistory`) is also used by import_test.ts.

import * as path from "@std/path";
import { DatabaseSync } from "node:sqlite";
import {
  arg,
  type Finding,
  finding,
  quit,
  type Session,
  start,
} from "./qa-core.ts";
import {
  BASE_PREFS,
  chrome,
  close,
  exec,
  open,
  phaseOptions,
  sleep,
} from "./autotest-browser.ts";
import { IMPORT_STATE, REDIRECT, RUN_IMPORT } from "./autotest-import.ts";

export type HistoryCase = "journal" | "wal" | "locked";
export const HISTORY_CASES: HistoryCase[] = ["journal", "wal", "locked"];

/** Pages the fixtures hold: every one has one visit, in the last 30 days. */
export const FIXTURE_PAGES = 12;

const SCHEMA = `
  CREATE TABLE meta(key LONGVARCHAR NOT NULL UNIQUE PRIMARY KEY, value LONGVARCHAR);
  CREATE TABLE urls(id INTEGER PRIMARY KEY AUTOINCREMENT, url LONGVARCHAR, title LONGVARCHAR,
    visit_count INTEGER DEFAULT 0 NOT NULL, typed_count INTEGER DEFAULT 0 NOT NULL,
    last_visit_time INTEGER NOT NULL, hidden INTEGER DEFAULT 0 NOT NULL);
  CREATE TABLE visits(id INTEGER PRIMARY KEY, url INTEGER NOT NULL, visit_time INTEGER NOT NULL,
    from_visit INTEGER, transition INTEGER DEFAULT 0 NOT NULL, segment_id INTEGER,
    visit_duration INTEGER DEFAULT 0 NOT NULL, incremented_omnibox_typed_score BOOLEAN DEFAULT FALSE NOT NULL,
    opener_visit INTEGER);
  CREATE INDEX urls_url_index ON urls (url);
  CREATE INDEX visits_url_index ON visits (url);
  CREATE INDEX visits_time_index ON visits (visit_time);
  INSERT INTO meta(key, value) VALUES ('version', '70'), ('last_compatible_version', '16');
`;

/** Microseconds since 1601, `daysAgo` days back. */
function chromeTime(daysAgo: number): number {
  return (Date.now() + 11644473600000 - daysAgo * 86400000) * 1000;
}

function addPages(db: DatabaseSync, count: number, from = 0): void {
  const url = db.prepare(
    "INSERT INTO urls(url, title, visit_count, last_visit_time) VALUES (?, ?, 1, ?)",
  );
  const visit = db.prepare(
    "INSERT INTO visits(url, visit_time, transition) VALUES (?, ?, 805306368)",
  );
  for (let i = from; i < from + count; i++) {
    const t = chromeTime(1 + (i % 25));
    const id = Number(
      url.run(`https://fixture${i}.example/page`, `Fixture page ${i}`, t)
        .lastInsertRowid,
    );
    visit.run(id, t);
  }
}

export interface BuiltHistory {
  /** The Default folder of the profile. */
  dir: string;
  /** Stops what keeps the database busy (a lock holder), deletes nothing else. */
  release(): Promise<void>;
}

const LOCK_HOLDER = `
  import { DatabaseSync } from "node:sqlite";
  const db = new DatabaseSync(Deno.args[0]);
  db.exec("PRAGMA locking_mode=EXCLUSIVE");
  db.exec("BEGIN EXCLUSIVE");
  db.exec("UPDATE meta SET value = value WHERE key = 'version'");
  console.log("locked");
  setInterval(() => {}, 1000);
`;

/**
 * Lays a Chromium profile out under `root` the way Chrome does
 * (`Local/Google/Chrome/User Data/Default`) with a History of FIXTURE_PAGES
 * pages, in one of three states:
 *  - journal: rollback journal (TRUNCATE, as Chrome does), rows in the file.
 *  - wal: WAL mode, the rows only in History-wal, the file holding the schema.
 *  - locked: rows in the file, an exclusive lock held by another process.
 */
export async function buildHistory(
  root: string,
  kind: HistoryCase,
): Promise<BuiltHistory> {
  const userData = path.join(root, "Local", "Google", "Chrome", "User Data");
  const dir = path.join(userData, "Default");
  Deno.mkdirSync(dir, { recursive: true });
  Deno.writeTextFileSync(
    path.join(userData, "Local State"),
    JSON.stringify({
      profile: { info_cache: { Default: { name: "Fixture" } } },
    }),
  );
  Deno.writeTextFileSync(
    path.join(dir, "Bookmarks"),
    JSON.stringify({
      roots: {
        bookmark_bar: {
          type: "folder",
          name: "Bookmarks bar",
          id: "1",
          children: [{
            type: "url",
            name: "Fixture bookmark",
            id: "5",
            url: "https://fixture.example/bookmark",
          }],
        },
        other: { type: "folder", name: "Other", id: "2", children: [] },
        synced: { type: "folder", name: "Mobile", id: "3", children: [] },
      },
    }),
  );
  const file = path.join(dir, "History");
  let holder: Deno.ChildProcess | null = null;
  if (kind === "wal") {
    const stage = Deno.makeTempDirSync({ prefix: "hune-history-stage-" });
    const db = new DatabaseSync(path.join(stage, "History"));
    db.exec("PRAGMA journal_mode=WAL");
    db.exec(SCHEMA);
    db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    addPages(db, FIXTURE_PAGES);
    // The rows are only in the -wal: copy while the writer is still open.
    for (const name of ["History", "History-wal", "History-shm"]) {
      try {
        Deno.copyFileSync(path.join(stage, name), path.join(dir, name));
      } catch { /* no -shm */ }
    }
    db.close();
    Deno.removeSync(stage, { recursive: true });
  } else {
    const db = new DatabaseSync(file);
    db.exec("PRAGMA journal_mode=TRUNCATE");
    db.exec(SCHEMA);
    addPages(db, FIXTURE_PAGES);
    db.close();
    if (kind === "locked") {
      holder = new Deno.Command(Deno.execPath(), {
        args: ["eval", "--quiet", LOCK_HOLDER, file],
        stdout: "piped",
        stderr: "null",
      }).spawn();
      const reader = holder.stdout.getReader();
      const first = await reader.read();
      reader.releaseLock();
      if (
        !new TextDecoder().decode(first.value ?? new Uint8Array()).includes(
          "locked",
        )
      ) {
        throw new Error("the lock holder did not take the lock");
      }
    }
  }
  return {
    dir,
    release: async () => {
      if (!holder) return;
      try {
        holder.kill();
      } catch { /* gone */ }
      await holder.status.catch(() => null);
    },
  };
}

const HISTORY_ROWS = `
  const conn = await PlacesUtils.promiseDBConnection();
  const rows = await conn.execute("SELECT count(DISTINCT place_id) AS n FROM moz_historyvisits");
  return rows[0].getResultByName("n");
`;

/** Runs the tour's import of a Chromium profile laid out by buildHistory. */
export async function importThroughTour(
  begin: () => Promise<Session>,
  end: (s: Session) => Promise<unknown>,
  root: string,
): Promise<
  {
    offered: boolean;
    before: number;
    after: number;
    kinds?: string[];
    rows?: unknown;
  }
> {
  const s = await begin();
  try {
    const { m } = s;
    await chrome(m, REDIRECT, [root]);
    const before = await chrome<number>(m, HISTORY_ROWS);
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
    if (!tiles) return { offered: false, before, after: before };
    const run = await exec(m, RUN_IMPORT, ["Chrome", false]);
    if (run?.error) return { offered: false, before, after: before };
    let state: { summary: string; rows: unknown } | null = null;
    for (let i = 0; i < 180; i++) {
      await sleep(1000);
      try {
        await m.setContext("content");
        state = await exec(m, IMPORT_STATE);
      } catch { /* redraw */ }
      if (state?.summary) break;
    }
    await sleep(2000);
    const after = await chrome<number>(m, HISTORY_ROWS);
    return {
      offered: true,
      before,
      after,
      kinds: run.kinds,
      rows: state?.rows,
    };
  } finally {
    await end(s);
  }
}

/**
 * QA check import-chromium-history (#76): the three database states each
 * bring all FIXTURE_PAGES pages into Hune's history.
 */
export async function checkImportChromiumHistory(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const results: Record<string, unknown> = {};
  for (const kind of HISTORY_CASES) {
    const root = Deno.makeTempDirSync({ prefix: `hune-history-${kind}-` });
    const built = await buildHistory(root, kind);
    try {
      const r = await importThroughTour(
        () => start(bin, { prefs: BASE_PREFS }),
        quit,
        root,
      );
      results[kind] = r;
      const got = r.after - r.before;
      if (got !== FIXTURE_PAGES) {
        f.push(finding(
          "import-chromium-history",
          `a Chromium History in the "${kind}" state brings ${got} of ${FIXTURE_PAGES} pages${
            r.offered ? "" : " (the history row is not even offered)"
          }`,
          JSON.stringify(r).slice(0, 3000),
          "visible bug",
          "hune/chrome/pages/import.js",
        ));
      }
    } finally {
      await built.release();
      try {
        Deno.removeSync(root, { recursive: true });
      } catch {
        /* a handle still open: the temporary folder is cleaned later */
      }
    }
  }
  d.cases = results;
}

if (import.meta.main) {
  const o = phaseOptions();
  o.quiet = true;
  const only = arg("--case", "");
  for (const kind of HISTORY_CASES.filter((k) => !only || k === only)) {
    const root = Deno.makeTempDirSync({ prefix: `hune-history-${kind}-` });
    const built = await buildHistory(root, kind);
    try {
      const r = await importThroughTour(() => open(o), close, root);
      console.log(
        JSON.stringify({ case: kind, expected: FIXTURE_PAGES, ...r }),
      );
    } finally {
      await built.release();
      Deno.removeSync(root, { recursive: true });
    }
  }
}
