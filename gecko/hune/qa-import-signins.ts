// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: the sign-ins an import carries (#174), from
// every Firefox-family layout the importer reads and from Chrome.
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
//                   Then the user signs in again in Hune and imports a
//                   second time: what Hune has since stays as it is.
//                   The same profile is imported from each place the
//                   importer looks on Windows: Zen, Firefox, the Microsoft
//                   Store Firefox, LibreWolf (absolute path), Waterfox.
//                   Then a Chrome profile made by hand (a DPAPI-protected
//                   test key, v10 cookies, a plain one, an app-bound v20 one):
//                   the first three come in, the v20 one is counted as
//                   locked by the browser. Its local storage, a LevelDB store
//                   written by hand (leveldb-fixture.ts), comes in too: the
//                   latest values, not the deleted one (#333).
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
import { item, levelDbFiles } from "./leveldb-fixture.ts";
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
  "qa-anon.test",
  "qa-chrome.test",
  "qa-chrome-session.test",
  "qa-chrome-plain.test",
  "qa-chrome-locked.test",
];

/** The container a Zen space would have (Firefox's "Work"). */
export const CONTAINER = 2;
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
  // Text that has no UTF-8 form (binary packed in a string).
  const odd = { odd: "a\\ud800b", oddLong: "\\ud800" + "ab".repeat(200) };
  if (set) {
    localStorage.setItem("token", new URLSearchParams(location.search).get("t") ?? "ls-ok");
    localStorage.setItem("long", "x".repeat(5000) + "ok");
    for (const [k, v] of Object.entries(odd)) localStorage.setItem(k, v);
  }
  const ls = localStorage.getItem("token");
  const long = localStorage.getItem("long");
  const oddOk = Object.entries(odd).every(([k, v]) => localStorage.getItem(k) === v);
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
  await fetch("/report?gone=" + localStorage.getItem("gone") + "&ls=" + encodeURIComponent(ls) + "&idb=" + encodeURIComponent(idb) +
    "&long=" + (long ? long.length + long.slice(-2) : "null") + "&odd=" + (oddOk ? "ok" : "wrong"));
})();
</script>`;

/** The test sites, on one port for both browsers (storage is per origin);
 *  `pages`: more pages, by path. */
export function sites(pages: Record<string, string> = {}) {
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
      // A sign-in as most sites keep one: the page cannot read it.
      if (url.pathname === "/sethttponly") {
        return new Response("<!doctype html>set", {
          headers: {
            ...html,
            "set-cookie": `sid=${v}; Max-Age=${MONTH}; Path=/; HttpOnly`,
          },
        });
      }
      // A visit without an account: a preference of the page.
      if (url.pathname === "/setseen") {
        return new Response("<!doctype html>set", {
          headers: {
            ...html,
            "set-cookie": `seen=1; Max-Age=${MONTH}; Path=/`,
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
      if (pages[url.pathname]) {
        return new Response(pages[url.pathname], { headers: html });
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

export const PREFS = {
  "network.dns.localDomains": HOSTS.join(","),
  "dom.security.https_only_mode": false,
  "dom.security.https_first": false,
  "dom.security.https_first_schemeless": false,
  "privacy.userContext.enabled": true,
  "browser.aboutwelcome.enabled": false,
};

/** Opens a tab (in a container when given) and waits for the server hit. */
export async function visit(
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
    // Seen without an account in the default container.
    anonymous: await sid(
      "qa-anon.test",
      at("qa-anon.test", "/whoami"),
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
    localStorageOdd: q.get("odd"),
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
  await set(at("qa-anon.test", "/setseen"), "qa-anon.test");
  await set(
    at("qa-anon.test", "/sethttponly?v=work"),
    "qa-anon.test",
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

/** Points the browser's AppData at `base`, where the source profile was put. */
export const POINT_APPDATA = `
  const [base] = arguments;
  for (const [key, dir] of [["AppData", PathUtils.join(base, "Roaming")], ["LocalAppData", PathUtils.join(base, "Local")]]) {
    const f = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
    f.initWithPath(dir);
    try { Services.dirsvc.undefine(key); } catch (_) { /* not cached yet */ }
    Services.dirsvc.set(key, f);
  }
  return true;`;

export const LOCKS = new Set(["parent.lock", "lock", ".parentlock", "user.js"]);

/**
 * Where each Firefox-family browser keeps its profiles on Windows (the
 * importer's GECKO list and the Microsoft Store Firefox), under the
 * temporary AppData; LibreWolf's profiles.ini gives an absolute path.
 */
const GECKO_LAYOUTS = [
  { label: "zen", key: "zen", root: ["Roaming", "zen"], absolute: false },
  {
    label: "firefox",
    key: "firefox",
    root: ["Roaming", "Mozilla", "Firefox"],
    absolute: false,
  },
  {
    label: "firefox-store",
    key: "firefox",
    root: [
      "Local",
      "Packages",
      "Mozilla.Firefox_qa",
      "LocalCache",
      "Roaming",
      "Mozilla",
      "Firefox",
    ],
    absolute: false,
  },
  {
    label: "librewolf",
    key: "librewolf",
    root: ["Roaming", "librewolf"],
    absolute: true,
  },
  {
    label: "waterfox",
    key: "waterfox",
    root: ["Roaming", "Waterfox"],
    absolute: false,
  },
];

/** Ticks only these rows, imports, and returns the step's rows and summary. */
export async function importSignins(m: M, kinds = ["cookies"]) {
  await openWelcome(m, "import");
  await poll(
    () =>
      m.executeScript(
        "return document.querySelectorAll('.what .srow').length;",
      ),
    (n: number) => n > 0,
    30,
  );
  const rows = await m.executeScript(
    `return [...document.querySelectorAll(".what input.check")].map((i) => i.value);`,
  );
  await m.executeScript(
    `for (const input of document.querySelectorAll(".what input.check")) {
       if (input.checked !== arguments[0].includes(input.value)) input.click();
     }
     document.getElementById("next").click();
     return true;`,
    [kinds],
  );
  const summary = await poll(
    () =>
      m.executeScript(
        "return document.querySelector('.imp-summary')?.textContent ?? '';",
      ),
    (t: string) => t.length > 0,
    120,
  );
  const steps = await m.executeScript(
    `return [...document.querySelectorAll(".imp-count")].map((e) => e.textContent);`,
  );
  return { rows, summary, steps };
}

/**
 * Newer sign-ins made in Hune since the import, and a storage access the
 * user has refused since; the second import must keep them.
 */
async function signInAgain(m: M, hits: Hit[], port: number) {
  const at = (host: string, p: string) => `http://${host}:${port}${p}`;
  await visit(
    m,
    hits,
    at("qa-plain.test", "/set?v=newer"),
    (h) => h.host === "qa-plain.test" && h.path === "/set",
  );
  await visit(
    m,
    hits,
    at("qa-ls.test", "/ls?set=1&t=newer"),
    (h) => h.host === "qa-ls.test" && h.path === "/report",
  );
  await m.setContext("chrome");
  await m.executeScript(
    `const [port] = arguments;
     const top = Services.scriptSecurityManager.createContentPrincipalFromOrigin("http://qa-top.test:" + port);
     Services.perms.addFromPrincipal(top, "3rdPartyStorage^http://qa-idp.test:" + port,
       Services.perms.DENY_ACTION, Services.perms.EXPIRE_NEVER);
     return true;`,
    [port],
  );
}

/**
 * A Chrome profile made by hand in the browser that imports it: Local State
 * holds a random test key protected by Windows for this user (DPAPI, as
 * Chrome does), Network/Cookies (database version 24: the value follows a
 * SHA-256 of its host) holds a "v10" cookie encrypted with it, a "v10"
 * session cookie, a plain one, and a "v20" (app-bound) one that cannot be
 * opened.
 */
const PLANT_CHROME = `
  const [base] = arguments;
  return (async () => {
    const userData = PathUtils.join(base, "Local", "Google", "Chrome", "User Data");
    const dir = PathUtils.join(userData, "Default");
    await IOUtils.makeDirectory(PathUtils.join(dir, "Network"), { createAncestors: true });
    // OSCrypto.encryptData takes text and protects its UTF-8: key bytes
    // under 128 are their own UTF-8, so the protected bytes are the key's,
    // as Chrome protects them.
    const raw = crypto.getRandomValues(new Uint8Array(32)).map((b) => b & 0x7f);
    const { OSCrypto } = ChromeUtils.importESModule("resource://gre/modules/OSCrypto_win.sys.mjs");
    const os = new OSCrypto();
    const wrapped = os.encryptData(String.fromCharCode(...raw));
    os.finalize();
    await IOUtils.writeJSON(PathUtils.join(userData, "Local State"), {
      os_crypt: { encrypted_key: btoa("DPAPI" + wrapped) },
      profile: { info_cache: { Default: { name: "Fixture" } }, last_used: "Default" },
    });
    await IOUtils.writeJSON(PathUtils.join(dir, "Bookmarks"), {
      // Chrome's migrator offers a profile only when it holds something.
      roots: { bookmark_bar: { children: [{ type: "url", name: "QA", url: "https://qa-chrome.example/",
                 date_added: "13300000000000000" }], type: "folder", name: "Bar" },
               other: { children: [], type: "folder", name: "Other" } },
      version: 1,
    });
    const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt"]);
    const v10 = async (host, value) => {
      const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(host)));
      const plain = new Uint8Array([...hash, ...new TextEncoder().encode(value)]);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain));
      return [...new TextEncoder().encode("v10"), ...iv, ...sealed];
    };
    const f = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
    f.initWithPath(PathUtils.join(dir, "Network", "Cookies"));
    const conn = Services.storage.openUnsharedDatabase(f);
    conn.executeSimpleSQL("CREATE TABLE meta (key LONGVARCHAR PRIMARY KEY, value LONGVARCHAR)");
    conn.executeSimpleSQL("INSERT INTO meta VALUES ('version', '24')");
    conn.executeSimpleSQL("CREATE TABLE cookies (creation_utc INTEGER, host_key TEXT, top_frame_site_key TEXT, name TEXT, value TEXT, encrypted_value BLOB, path TEXT, expires_utc INTEGER, is_secure INTEGER, is_httponly INTEGER, last_access_utc INTEGER, has_expires INTEGER, is_persistent INTEGER, priority INTEGER, samesite INTEGER, source_scheme INTEGER)");
    const month = (Date.now() + 30 * 864e5 + 11644473600000) * 1000;
    const rows = [
      ["qa-chrome.test", "", await v10("qa-chrome.test", "chrome"), 1],
      ["qa-chrome-session.test", "", await v10("qa-chrome-session.test", "csession"), 0],
      ["qa-chrome-plain.test", "plain-chrome", [], 1],
      ["qa-chrome-locked.test", "", [...new TextEncoder().encode("v20"), ...crypto.getRandomValues(new Uint8Array(40))], 1],
    ];
    for (const [host, value, enc, persistent] of rows) {
      const st = conn.createStatement("INSERT INTO cookies VALUES (0, :host, '', 'sid', :value, :enc, '/', :exp, 0, 0, 0, :persistent, :persistent, 1, -1, 1)");
      st.params.host = host;
      st.params.value = value;
      st.bindBlobByName("enc", enc);
      st.params.exp = persistent ? month : 0;
      st.params.persistent = persistent;
      st.execute();
      st.finalize();
    }
    conn.close();
    return true;
  })();`;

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
  const work = Deno.makeTempDirSync({ prefix: "hune-qa-signins-" });
  let zen: Session | undefined;
  let hune: Session | undefined;
  const want: Record<string, string | null> = {
    plain: "plain",
    multi: "default",
    container: "work",
    anonymous: "work",
    session: "session",
    partitioned: "embed",
    storageAccess: "idp",
    localStorage: "ls-ok",
    localStorageLong: "5002ok",
    localStorageOdd: "ok",
  };
  try {
    zen = await start(bin, { prefs: PREFS });
    await signIn(zen.m, web.hits, web.port);
    const before = await probe(zen.m, web.hits, web.port, CONTAINER) as Record<
      string,
      string | null
    >;
    d.before = before;
    await quit(zen);
    for (const [k, v] of Object.entries(want)) {
      if (before[k] !== v) {
        bad(
          `the first browser did not keep ${k}: the test itself is broken`,
          before,
        );
      }
    }
    const after: Record<string, unknown> = {};
    d.after = after;
    for (const layout of GECKO_LAYOUTS) {
      const base = path.join(work, layout.label);
      const root = path.join(base, ...layout.root);
      const dir = path.join(root, "Profiles", "qa.fixture");
      Deno.mkdirSync(dir, { recursive: true });
      Deno.mkdirSync(path.join(base, "Local"), { recursive: true });
      for (const e of Deno.readDirSync(zen.profile)) {
        if (LOCKS.has(e.name)) continue;
        await copy(path.join(zen.profile, e.name), path.join(dir, e.name));
      }
      Deno.writeTextFileSync(
        path.join(root, "profiles.ini"),
        layout.absolute
          ? `[Profile0]\nName=Fixture\nIsRelative=0\nPath=${dir}\nDefault=1\n`
          : "[Profile0]\nName=Fixture\nIsRelative=1\nPath=Profiles/qa.fixture\nDefault=1\n",
      );
      hune = await start(bin, {
        prefs: { ...PREFS, "hune.import.defaultBrowser": layout.key },
      });
      const { m } = hune;
      await m.setContext("chrome");
      await m.executeScript(POINT_APPDATA, [base]);
      if (layout.label === "zen") {
        // The two long values must be stored compressed, or the Snappy path is not tested.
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
        if (d.compressed !== 2) {
          bad(
            "the long local storage values are not stored compressed",
            d.compressed,
          );
        }
      }
      const run = await importSignins(m);
      const got = await probe(m, web.hits, web.port);
      after[layout.label] = { ...run, got };
      if (layout.label === "zen") {
        await signInAgain(m, web.hits, web.port);
        const again = await importSignins(m);
        const kept = await probe(m, web.hits, web.port);
        await m.setContext("chrome");
        const refused = await m.executeScript(
          `const [port] = arguments;
           const top = Services.scriptSecurityManager.createContentPrincipalFromOrigin("http://qa-top.test:" + port);
           return Services.perms.testExactPermissionFromPrincipal(top, "3rdPartyStorage^http://qa-idp.test:" + port) ===
             Services.perms.DENY_ACTION;`,
          [web.port],
        );
        d.secondImport = { ...again, kept, refused };
        const wantKept: Record<string, string | null> = {
          ...want,
          plain: "newer",
          localStorage: "newer",
        };
        delete wantKept.storageAccess;
        for (const [k, v] of Object.entries(wantKept)) {
          if (kept[k as keyof typeof kept] !== v) {
            bad(`a second import changed ${k}`, { kept, want: v });
          }
        }
        if (!refused) {
          bad("a second import gave back a refused storage access", refused);
        }
      }
      await quit(hune);
      hune = undefined;
      for (const [k, v] of Object.entries(want)) {
        if (before[k] === v && got[k as keyof typeof got] !== v) {
          bad(
            `${layout.label}: ${k}: the sign-in did not come with the import`,
            { got, summary: run.summary },
          );
        }
      }
    }

    // Chrome: what can be opened comes in, the app-bound cookie is counted.
    const base = path.join(work, "chrome");
    Deno.mkdirSync(path.join(base, "Roaming"), { recursive: true });
    hune = await start(bin, {
      prefs: { ...PREFS, "hune.import.defaultBrowser": "chrome" },
    });
    const { m } = hune;
    await m.setContext("chrome");
    await m.executeScript(POINT_APPDATA, [base]);
    await m.executeScript(PLANT_CHROME, [base]);
    const store = path.join(
      base,
      "Local",
      "Google",
      "Chrome",
      "User Data",
      "Default",
      "Local Storage",
      "leveldb",
    );
    Deno.mkdirSync(store, { recursive: true });
    const lsAt = `http://qa-ls.test:${web.port}`;
    const files = levelDbFiles(
      [
        item(lsAt, "token", "chrome-old"),
        item(lsAt, "gone", "chrome"),
        item(lsAt, "long", "x".repeat(5000) + "ok"),
      ],
      [item(lsAt, "token", "chrome-ls é→"), item(lsAt, "gone", null)],
      [item(lsAt, "token", "chrome-stale")],
    );
    for (const [name, bytes] of Object.entries(files)) {
      Deno.writeFileSync(path.join(store, name), bytes);
    }
    const run = await importSignins(m);
    const at = (host: string) => `http://${host}:${web.port}/whoami`;
    const chrome: Record<string, unknown> = { ...run };
    for (
      const host of [
        "qa-chrome.test",
        "qa-chrome-session.test",
        "qa-chrome-plain.test",
        "qa-chrome-locked.test",
      ]
    ) {
      chrome[host] = (await visit(m, web.hits, at(host), (h) =>
        h.host === host && h.path === "/whoami"))?.sid ?? null;
    }
    const ls = new URLSearchParams(
      (await visit(
        m,
        web.hits,
        `${lsAt}/ls`,
        (h) => h.host === "qa-ls.test" && h.path === "/report",
      ))?.query ?? "",
    );
    chrome.localStorage = [ls.get("ls"), ls.get("long"), ls.get("gone")];
    d.chrome = chrome;
    if (
      JSON.stringify(chrome.localStorage) !==
        JSON.stringify(["chrome-ls é→", "5002ok", "null"])
    ) {
      bad("chrome: the local storage did not come in", chrome.localStorage);
    }
    const wantChrome: Record<string, string | null> = {
      "qa-chrome.test": "chrome",
      "qa-chrome-session.test": "csession",
      "qa-chrome-plain.test": "plain-chrome",
      "qa-chrome-locked.test": null,
    };
    if (!(run.rows as string[]).includes("cookies")) {
      bad("chrome: the Cookies row is not offered", run.rows);
    }
    for (const [host, v] of Object.entries(wantChrome)) {
      if (chrome[host] !== v) {
        bad(`chrome: ${host} came in as ${chrome[host]}, not ${v}`, chrome);
      }
    }
    if (
      !(run.steps as string[]).some((t) =>
        t.includes("3, 1 locked by the browser")
      )
    ) {
      bad(
        "chrome: the row does not say one sign-in stays locked by the browser",
        run.steps,
      );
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
