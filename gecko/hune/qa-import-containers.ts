// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: `import-containers` (#332). A first Hune, standing
// in for Zen, holds two accounts of one test site: one in the default
// container, one in the "Work" container (cookie and local storage). Its
// profile is imported into:
//   1. a Hune that already has spaces "Personal" and "Work", both on the
//      shared cookies, with the "Cookies" row only: both accounts arrive, the
//      second in a new space "Work 2" with its own cookies; the two spaces
//      that existed keep their name and their cookies. Imported again: no
//      other space, the same cookies;
//   2. a fresh Hune, with Zen's spaces too: the Zen space on that container
//      ("Boulot") gets those cookies, its tab opens signed in to the second
//      account, and no other space is made for the container.
//
// Every profile here is a temporary test profile; cookies and stored values
// are fixed test strings.

import * as path from "@std/path";
import { copy } from "@std/fs";
import {
  type Finding,
  finding,
  poll,
  quit,
  type Session,
  start,
} from "./qa-core.ts";
import {
  CONTAINER,
  importSignins,
  LOCKS,
  POINT_APPDATA,
  PREFS,
  sites,
  visit,
} from "./qa-import-signins.ts";

type M = Session["m"];

const HOST = "qa-multi.test";

/** The site's storage page: each step tells the server, so a stuck one shows. */
const STORAGE_PAGE = `<!doctype html><title>storage</title><script>
(async () => {
  const set = new URLSearchParams(location.search).get("set");
  await fetch("/stage?start");
  if (set) localStorage.setItem("token", set);
  await fetch("/report?ls=" + encodeURIComponent(localStorage.getItem("token")));
  const r = indexedDB.open("qa", 1);
  r.onsuccess = () => fetch("/stage?idb");
  r.onerror = () => fetch("/stage?idb-error");
})();
</script>`;

interface Space {
  name: string;
  jar: number;
}

const SPACES = `
  const store = JSON.parse(Services.prefs.getStringPref("hune.workspaces.v4.store", "{}") || "{}");
  return (store.data ?? []).map(([, ws]) => ({ name: ws.name, jar: ws.userContextId ?? 0 }));`;

/** Zen's own session file: "Boulot" is on the container, "Perso" on none. */
const PLANT_ZEN = `
  const [file, url, container] = arguments;
  return IOUtils.writeJSON(file, {
    spaces: [
      { uuid: "{qa-perso}", name: "Perso", position: 1000, containerTabId: 0 },
      { uuid: "{qa-boulot}", name: "Boulot", position: 2000, containerTabId: container },
    ],
    tabs: [
      { entries: [{ url, title: "Boulot tab" }], index: 1, zenWorkspace: "{qa-boulot}", userContextId: container, pinned: true },
    ],
  }, { compress: true }).then(() => true);`;

const spaces = async (m: M) => {
  await m.setContext("chrome");
  return await m.executeScript(SPACES) as Space[];
};

export async function checkImportContainers(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(finding(
      "import-containers",
      what,
      JSON.stringify(got).slice(0, 3000),
      "visible bug",
      "hune/chrome/pages/import.js",
    ));
  const web = sites({ "/storage": STORAGE_PAGE });
  const work = Deno.makeTempDirSync({ prefix: "hune-qa-containers-" });
  const at = (p: string) => `http://${HOST}:${web.port}${p}`;
  /** Opens the storage page in a cookie jar; its token, once it has also
   *  opened its database, else the steps it went through. A page served that
   *  never runs (#49: its content process is slow to start, seen before any
   *  import too) is opened once more; one that runs and gets stuck is not. */
  const storage = async (
    m: M,
    jar: number,
    set = "",
    again = true,
  ): Promise<string | null> => {
    const from = web.hits.length;
    await visit(
      m,
      web.hits,
      at(`/storage?set=${set}`),
      (h) => h.host === HOST && h.query.startsWith("?idb"),
      jar,
    );
    const steps = web.hits.slice(from).filter((h) => h.host === HOST);
    if (again && !steps.some((h) => h.query === "?start")) {
      d.neverRan = (d.neverRan as number ?? 0) + 1;
      return await storage(m, jar, set, false);
    }
    const report = steps.find((h) => h.path === "/report");
    return report && steps.some((h) => h.query === "?idb")
      ? new URLSearchParams(report.query).get("ls")
      : `stuck after ${steps.map((h) => h.path + h.query).join(", ")}`;
  };
  /** The account the site sees, and its stored token, in a cookie jar. */
  const account = async (m: M, jar: number) => {
    const sid = (await visit(
      m,
      web.hits,
      at("/whoami"),
      (h) => h.host === HOST && h.path === "/whoami",
      jar,
    ))?.sid ?? null;
    return [sid, await storage(m, jar)];
  };
  const signIn = async (m: M, jar: number, v: string) => {
    await visit(
      m,
      web.hits,
      at(`/set?v=${v}`),
      (h) => h.host === HOST && h.path === "/set",
      jar,
    );
    await storage(m, jar, `ls-${v}`);
  };
  const same = (a: unknown, b: unknown) =>
    JSON.stringify(a) === JSON.stringify(b);
  const HOME = ["home", "ls-home"];
  const OFFICE = ["office", "ls-office"];
  let zen: Session | undefined;
  let hune: Session | undefined;
  try {
    zen = await start(bin, { prefs: PREFS });
    await signIn(zen.m, 0, "home");
    await signIn(zen.m, CONTAINER, "office");
    d.before = [await account(zen.m, 0), await account(zen.m, CONTAINER)];
    await quit(zen);
    if (!same(d.before, [HOME, OFFICE])) {
      bad("harness: the first browser did not keep both accounts", d.before);
      return;
    }
    const root = path.join(work, "Roaming", "zen");
    const dir = path.join(root, "Profiles", "qa.fixture");
    Deno.mkdirSync(dir, { recursive: true });
    Deno.mkdirSync(path.join(work, "Local"), { recursive: true });
    for (const e of Deno.readDirSync(zen.profile)) {
      if (LOCKS.has(e.name)) continue;
      await copy(path.join(zen.profile, e.name), path.join(dir, e.name));
    }
    Deno.writeTextFileSync(
      path.join(root, "profiles.ini"),
      "[Profile0]\nName=Fixture\nIsRelative=1\nPath=Profiles/qa.fixture\nDefault=1\n",
    );
    const prefs = {
      ...PREFS,
      "hune.import.defaultBrowser": "zen",
      "intl.locale.requested": "en-US",
    };

    // 1. Cookies only, over spaces that exist.
    hune = await start(bin, { prefs });
    let m = hune.m;
    await m.setContext("chrome");
    await m.executeScript(POINT_APPDATA, [work]);
    await poll(
      () =>
        m.executeScript(
          `return !!document.querySelector("#hune-spaces .hune-spaces-dot");`,
        ),
      Boolean,
    );
    await m.executeScript(
      `window.dispatchEvent(new CustomEvent("hune-spaces-setup", { detail: JSON.stringify(["Personal", "Work"]) })); return true;`,
    );
    const had = await poll(() => spaces(m), (v) => v?.length === 2, 15);
    d.had = had;
    const first = await importSignins(m);
    const got = await poll(() => spaces(m), (v) => (v?.length ?? 0) > 2, 10);
    d.cookiesOnly = { ...first, spaces: got };
    const own = got.find((s) => s.jar > 0);
    if (!same(got.slice(0, 2), had)) {
      bad("a space that existed changed its name or its cookies", got);
    }
    if (got.length !== 3 || own?.name !== "Work 2") {
      bad("the second account did not get a space of its own", got);
    }
    const seen = [
      await account(m, 0),
      own ? await account(m, own.jar) : null,
    ];
    d.accounts = seen;
    if (!same(seen, [HOME, OFFICE])) {
      bad("the two accounts did not both arrive, each in its space", seen);
    }
    d.again = await importSignins(m);
    await new Promise((r) => setTimeout(r, 2000));
    const later = await spaces(m);
    d.spacesAgain = later;
    if (!same(later, got)) {
      bad("importing again changed the spaces", later);
    }
    await quit(hune);
    hune = undefined;

    // 2. With Zen's spaces.
    hune = await start(bin, { prefs });
    m = hune.m;
    await m.setContext("chrome");
    await m.executeScript(PLANT_ZEN, [
      path.join(dir, "zen-sessions.jsonlz4"),
      at("/whoami?tab"),
      CONTAINER,
    ]);
    await m.executeScript(POINT_APPDATA, [work]);
    const both = await importSignins(m, ["cookies", "spaces"]);
    const made = await poll(
      () => spaces(m),
      (v) => !!v?.some((s) => s.name === "Boulot"),
      15,
    );
    d.withSpaces = { ...both, spaces: made };
    const boulot = made.find((s) => s.name === "Boulot");
    if (!boulot?.jar || made.filter((s) => s.jar > 0).length !== 1) {
      bad("Zen's space did not get its container's cookies", made);
    }
    const from = web.hits.length;
    const tab = await poll(
      () =>
        m.executeScript(
          `const t = [...gBrowser.tabs].find((t) => (t.linkedBrowser.currentURI.spec + (SessionStore.getLazyTabValue?.(t, "url") ?? "")).includes("/whoami?tab"));
           if (!t) return null;
           gBrowser.selectedTab = t;
           return { jar: t.userContextId ?? 0 };`,
        ),
      (v) => v !== null,
      15,
    );
    const hit = await poll(
      () =>
        Promise.resolve(
          web.hits.slice(from).find((h) => h.query === "?tab") ?? null,
        ),
      (h) => h !== null,
      // A sleeping tab starts a content process, slow on a loaded runner (#49).
      60,
    );
    d.tab = { tab, sid: hit?.sid ?? null };
    if (tab?.jar !== boulot?.jar || hit?.sid !== "office") {
      bad("the space's tab is not signed in to its account", d.tab);
    }
  } finally {
    if (hune) await quit(hune);
    if (zen) await quit(zen).catch(() => false);
    await web.close();
    try {
      Deno.removeSync(work, { recursive: true });
    } catch { /* removed with the run's sandbox */ }
  }
}
