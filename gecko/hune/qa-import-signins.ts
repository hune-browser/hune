// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: the sign-ins an import from a Zen profile carries
// (#174).
//
//   import-signins  A first Hune, standing in for Zen (same engine, same
//                   profile files), signs in to local test sites in each way
//                   a site keeps a sign-in: a cookie of the default
//                   container, a cookie of a container (a Zen space's own),
//                   the same site in both, a session cookie (kept by the
//                   session file), a cookie of a site embedded in another
//                   (partitioned), a storage access grant to an embedded
//                   site, localStorage and IndexedDB. Its profile is then
//                   imported into a fresh Hune ("Cookies" row only) and each
//                   site is visited again: the server records which cookie
//                   came back, the pages report their storage. IndexedDB
//                   is recorded, not required: it does not come in.
//
// Every profile here is a temporary test profile; nothing is read from a
// real one. The cookies and stored values are fixed test strings.

/// <reference path="../libs/@types/gecko/index.d.ts" />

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
import { openWelcome } from "./qa-onboarding.ts";

type M = Session["m"];

const HOSTS = [
  "qa-plain.test",
  "qa-multi.test",
  "qa-container.test",
  "qa-session.test",
  "qa-top.test",
  "qa-embed.test",
  "qa-idp.test",
  "qa-ls.test",
];

/** The container a Zen space would have (Firefox's "Work"). */
const CONTAINER = 2;
const MONTH = 30 * 86400;

interface Hit {
  host: string;
  path: string;
  query: string;
  sid: string | null;
}

const LS_PAGE = `<!doctype html><title>ls</title><script>
(async () => {
  const set = location.search.includes("set=1");
  if (set) localStorage.setItem("token", "ls-ok");
  if (set) localStorage.setItem("long", "x".repeat(5000) + "ok");
  const ls = localStorage.getItem("token");
  const long = localStorage.getItem("long");
  const idb = await new Promise((res) => {
    const r = indexedDB.open("qa", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("s");
    r.onsuccess = () => {
      const st = r.result.transaction("s", "readwrite").objectStore("s");
      if (set) st.put("idb-ok", "token");
      const g = st.get("token");
      g.onsuccess = () => res(g.result ?? null);
      g.onerror = () => res("error");
    };
    r.onerror = () => res("error");
  });
  await fetch("/report?ls=" + encodeURIComponent(ls) + "&idb=" + encodeURIComponent(idb) +
    "&long=" + (long ? long.length + long.slice(-2) : "null"));
})();
</script>`;

/** The test sites, on one port for both browsers (storage is per origin). */
function sites() {
  const hits: Hit[] = [];
  const server: Deno.HttpServer<Deno.NetAddr> = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen: () => {} },
    (req): Response => {
      const url = new URL(req.url);
      const host = (req.headers.get("host") ?? "").split(":")[0];
      const sid = (req.headers.get("cookie") ?? "").split(/;\s*/)
        .find((c) => c.startsWith("sid="))?.slice(4) ?? null;
      hits.push({ host, path: url.pathname, query: url.search, sid });
      const html = { "content-type": "text/html; charset=utf-8" };
      const v = url.searchParams.get("v") ?? "";
      if (url.pathname === "/set") {
        return new Response("<!doctype html>set", {
          headers: {
            ...html,
            "set-cookie": `sid=${v}; Max-Age=${MONTH}; Path=/`,
          },
        });
      }
      if (url.pathname === "/setsession") {
        return new Response("<!doctype html>set", {
          headers: { ...html, "set-cookie": `sid=${v}; Path=/` },
        });
      }
      if (url.pathname === "/top") {
        const embed = url.searchParams.get("embed") ?? "";
        const p = url.searchParams.get("p") ?? "whoami";
        return new Response(
          `<!doctype html><iframe src="http://${embed}:${port}/${p}"></iframe>`,
          { headers: html },
        );
      }
      if (url.pathname === "/ls") {
        return new Response(LS_PAGE, { headers: html });
      }
      return new Response("<!doctype html>ok", { headers: html });
    },
  );
  const port: number = server.addr.port;
  return { port, hits, close: () => server.shutdown() };
}

const PREFS = {
  "network.dns.localDomains": HOSTS.join(","),
  "dom.security.https_only_mode": false,
  "dom.security.https_first": false,
  "dom.security.https_first_schemeless": false,
  "privacy.userContext.enabled": true,
  "browser.aboutwelcome.enabled": false,
};

/** Opens a tab (in a container when given) and waits for the server hit. */
async function visit(
  m: M,
  hits: Hit[],
  url: string,
  until: (h: Hit) => boolean,
  userContextId = 0,
): Promise<Hit | null> {
  const from = hits.length;
  await m.setContext("chrome");
  await m.executeScript(
    `const [url, uc] = arguments;
     gBrowser.selectedTab = gBrowser.addTab(url, {
       userContextId: uc,
       triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
     });
     return true;`,
    [url, userContextId],
  );
  const found = await poll(
    () => Promise.resolve(hits.slice(from).find(until) ?? null),
    (h) => h !== null,
    20,
  );
  return found;
}

/** What each way of keeping a sign-in gives back, in one browser. */
async function probe(m: M, hits: Hit[], port: number, containerOf = 0) {
  const at = (host: string, p: string) => `http://${host}:${port}${p}`;
  const sid = async (host: string, url: string, uc = 0) =>
    (await visit(
      m,
      hits,
      url,
      (h) => h.host === host && h.path === "/whoami",
      uc,
    ))
      ?.sid ?? null;
  const report = await visit(
    m,
    hits,
    at("qa-ls.test", "/ls"),
    (h) => h.host === "qa-ls.test" && h.path === "/report",
  );
  const q = new URLSearchParams(report?.query ?? "");
  return {
    plain: await sid("qa-plain.test", at("qa-plain.test", "/whoami")),
    multi: await sid("qa-multi.test", at("qa-multi.test", "/whoami")),
    container: await sid(
      "qa-container.test",
      at("qa-container.test", "/whoami"),
      containerOf,
    ),
    session: await sid("qa-session.test", at("qa-session.test", "/whoami")),
    partitioned: await sid(
      "qa-embed.test",
      at("qa-top.test", "/top?embed=qa-embed.test"),
    ),
    storageAccess: await sid(
      "qa-idp.test",
      at("qa-top.test", "/top?embed=qa-idp.test"),
    ),
    localStorage: q.get("ls"),
    // Over 16 bytes and repetitive: stored compressed (Snappy).
    localStorageLong: q.get("long"),
    indexedDB: q.get("idb"),
  };
}

/** The sign-ins the first browser makes, as a user of Zen would have them. */
async function signIn(m: M, hits: Hit[], port: number) {
  const at = (host: string, p: string) => `http://${host}:${port}${p}`;
  const set = (url: string, host: string, uc = 0) =>
    visit(
      m,
      hits,
      url,
      (h) => h.host === host && h.path.startsWith("/set"),
      uc,
    );
  await set(at("qa-plain.test", "/set?v=plain"), "qa-plain.test");
  await set(at("qa-multi.test", "/set?v=default"), "qa-multi.test");
  await set(at("qa-multi.test", "/set?v=work"), "qa-multi.test", CONTAINER);
  await set(
    at("qa-container.test", "/set?v=work"),
    "qa-container.test",
    CONTAINER,
  );
  // An embed of the container-only site in the default container: its
  // partitioned cookie must not hide the container's sign-in.
  await visit(
    m,
    hits,
    at("qa-top.test", "/top?embed=qa-container.test&p=set%3Fv%3Dembedded"),
    (h) => h.host === "qa-container.test" && h.path === "/set",
  );
  await set(at("qa-session.test", "/setsession?v=session"), "qa-session.test");
  await visit(
    m,
    hits,
    at("qa-top.test", "/top?embed=qa-embed.test&p=set%3Fv%3Dembed"),
    (h) => h.host === "qa-embed.test" && h.path === "/set",
  );
  await set(at("qa-idp.test", "/set?v=idp"), "qa-idp.test");
  await m.setContext("chrome");
  await m.executeScript(
    `const [port] = arguments;
     const top = Services.scriptSecurityManager.createContentPrincipalFromOrigin("http://qa-top.test:" + port);
     Services.perms.addFromPrincipal(top, "3rdPartyStorage^http://qa-idp.test:" + port,
       Services.perms.ALLOW_ACTION, Services.perms.EXPIRE_NEVER);
     return true;`,
    [port],
  );
  await visit(
    m,
    hits,
    at("qa-ls.test", "/ls?set=1"),
    (h) => h.host === "qa-ls.test" && h.path === "/report",
  );
}

/** Points the browser's AppData at `base`, where the Zen profile was put. */
const POINT_APPDATA = `
  const [base] = arguments;
  for (const [key, dir] of [["AppData", PathUtils.join(base, "Roaming")], ["LocalAppData", PathUtils.join(base, "Local")]]) {
    const f = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
    f.initWithPath(dir);
    try { Services.dirsvc.undefine(key); } catch (_) { /* not cached yet */ }
    Services.dirsvc.set(key, f);
  }
  return true;`;

const LOCKS = new Set(["parent.lock", "lock", ".parentlock", "user.js"]);

export async function checkImportSignins(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(finding(
      "import-signins",
      what,
      JSON.stringify(got).slice(0, 3000),
      "visible bug",
      "hune/chrome/pages/import.js",
    ));
  const web = sites();
  const base = Deno.makeTempDirSync({ prefix: "hune-qa-signins-" });
  let zen: Session | undefined;
  let hune: Session | undefined;
  try {
    zen = await start(bin, { prefs: PREFS });
    await signIn(zen.m, web.hits, web.port);
    d.before = await probe(zen.m, web.hits, web.port, CONTAINER);
    await quit(zen);
    const dir = path.join(base, "Roaming", "zen", "Profiles", "qa.fixture");
    Deno.mkdirSync(dir, { recursive: true });
    for (const e of Deno.readDirSync(zen.profile)) {
      if (LOCKS.has(e.name)) continue;
      await copy(path.join(zen.profile, e.name), path.join(dir, e.name));
    }
    Deno.mkdirSync(path.join(base, "Local"), { recursive: true });
    Deno.writeTextFileSync(
      path.join(base, "Roaming", "zen", "profiles.ini"),
      "[Profile0]\nName=Fixture\nIsRelative=1\nPath=Profiles/qa.fixture\nDefault=1\n",
    );

    hune = await start(bin, {
      prefs: { ...PREFS, "hune.import.defaultBrowser": "zen" },
    });
    const { m } = hune;
    await m.setContext("chrome");
    await m.executeScript(POINT_APPDATA, [base]);
    // The long value must be stored compressed, or the Snappy path is not tested.
    d.compressed = await m.executeScript(
      `const f = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
       f.initWithPath(arguments[0]);
       const conn = Services.storage.openDatabase(f);
       const st = conn.createStatement("SELECT count(*) AS n FROM data WHERE compression_type = 1");
       try { st.executeStep(); return st.row.n; } finally { st.finalize(); conn.close(); }`,
      [path.join(
        dir,
        "storage",
        "default",
        `http+++qa-ls.test+${web.port}`,
        "ls",
        "data.sqlite",
      )],
    );
    if (d.compressed !== 1) {
      bad(
        "the long local storage value is not stored compressed",
        d.compressed,
      );
    }
    await openWelcome(m, "import");
    await poll(
      () =>
        m.executeScript(
          "return document.querySelectorAll('.what .srow').length;",
        ),
      (n: number) => n > 0,
      30,
    );
    d.rows = await m.executeScript(
      `return [...document.querySelectorAll(".what input.check")].map((i) => i.value);`,
    );
    await m.executeScript(
      `for (const input of document.querySelectorAll(".what input.check")) {
         if (input.checked !== (input.value === "cookies")) input.click();
       }
       document.getElementById("next").click();
       return true;`,
    );
    d.summary = await poll(
      () =>
        m.executeScript(
          "return document.querySelector('.imp-summary')?.textContent ?? '';",
        ),
      (t: string) => t.length > 0,
      120,
    );
    const after = await probe(m, web.hits, web.port);
    d.after = after;
    const want: Record<string, string | null> = {
      plain: "plain",
      multi: "default",
      container: "work",
      session: "session",
      partitioned: "embed",
      storageAccess: "idp",
      localStorage: "ls-ok",
      localStorageLong: "5002ok",
    };
    const before = d.before as Record<string, string | null>;
    for (const [k, v] of Object.entries(want)) {
      if (before[k] !== v) {
        bad(
          `the first browser did not keep ${k}: the test itself is broken`,
          before,
        );
      } else if (after[k as keyof typeof after] !== v) {
        bad(`${k}: the sign-in did not come with the import`, after);
      }
    }
  } finally {
    if (hune) await quit(hune);
    if (zen) await quit(zen).catch(() => false);
    await web.close();
    try {
      Deno.removeSync(base, { recursive: true });
    } catch { /* removed with the run's sandbox */ }
  }
}
