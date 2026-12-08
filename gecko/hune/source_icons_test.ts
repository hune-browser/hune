// SPDX-License-Identifier: MPL-2.0
//
// Icons of imported bookmarks: copied from the source browser's own icon
// database first (HuneImportCore sourceIcons), then asked from the network
// only for the rest (iconOrigins, HuneIconFinder); and the background pass's
// count (HuneFaviconsCore fetchIcons, saveForSite; QA verdict). Every
// database here is built by hand in a temporary folder: no real profile is
// read.
//
//   deno test -A hune/source_icons_test.ts

import { assert, assertEquals } from "@std/assert";
import * as path from "@std/path";
import { DatabaseSync } from "node:sqlite";
import {
  iconOrigins,
  rootIconUrls,
  sourceIcons,
  storedIcon,
} from "./chrome/modules/HuneImportCore.mjs";
import {
  fetchIcons,
  saveForSite,
  sitesOf,
} from "./chrome/modules/HuneFaviconsCore.mjs";
import { faviconsAutoVerdict } from "./qa-rc6layout.ts";

const here = path.dirname(path.fromFileUrl(import.meta.url));
const read = (...p: string[]) => Deno.readTextFileSync(path.join(here, ...p));

// A 16x16 PNG, one colour (bytes built by hand).
const PNG = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAG0lEQVR4nGNQ6jjznxLMMGrAqAGjBvwfJgYAAIlUdR9HhkXhAAAAAElFTkSuQmCC",
  ),
  (c) => c.charCodeAt(0),
);
const SVG = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>',
);
const HTML = new TextEncoder().encode("<!doctype html><html><p>404</p>");

type Row = Record<string, unknown>;
function querier(db: DatabaseSync) {
  return (sql: string, params: Record<string, unknown>, columns: string[]) =>
    Promise.resolve(
      (db.prepare(sql).all(params as Record<string, string>) as Row[]).map((
        r,
      ) => Object.fromEntries(columns.map((c) => [c, r[c]]))),
    );
}

function tempDb(name: string): { db: DatabaseSync; dir: string } {
  const dir = Deno.makeTempDirSync({ prefix: "hune-icons-test-" });
  return { db: new DatabaseSync(path.join(dir, name)), dir };
}

/** A Firefox-family favicons.sqlite, the tables the import reads. */
function geckoFavicons() {
  const t = tempDb("favicons.sqlite");
  t.db.exec(`
    CREATE TABLE moz_icons (id INTEGER PRIMARY KEY, icon_url TEXT NOT NULL,
      fixed_icon_url_hash INTEGER NOT NULL DEFAULT 0, width INTEGER NOT NULL DEFAULT 0,
      root INTEGER NOT NULL DEFAULT 0, color INTEGER, expire_ms INTEGER NOT NULL DEFAULT 0,
      flags INTEGER NOT NULL DEFAULT 0, data BLOB);
    CREATE TABLE moz_pages_w_icons (id INTEGER PRIMARY KEY, page_url TEXT NOT NULL,
      page_url_hash INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE moz_icons_to_pages (page_id INTEGER NOT NULL, icon_id INTEGER NOT NULL,
      expire_ms INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (page_id, icon_id));
  `);
  let icon = 0;
  let page = 0;
  const pages = new Map<string, number>();
  return {
    ...t,
    icon(url: string, width: number, data: Uint8Array, root = 0) {
      icon++;
      t.db.prepare(
        "INSERT INTO moz_icons (id, icon_url, width, root, data) VALUES (?, ?, ?, ?, ?)",
      ).run(icon, url, width, root, data);
      return icon;
    },
    link(pageUrl: string, iconId: number) {
      if (!pages.has(pageUrl)) {
        page++;
        pages.set(pageUrl, page);
        t.db.prepare(
          "INSERT INTO moz_pages_w_icons (id, page_url) VALUES (?, ?)",
        )
          .run(page, pageUrl);
      }
      t.db.prepare(
        "INSERT INTO moz_icons_to_pages (page_id, icon_id) VALUES (?, ?)",
      )
        .run(pages.get(pageUrl)!, iconId);
    },
  };
}

Deno.test("source icons (Firefox family): the page's own icon, its best size", async () => {
  const f = geckoFavicons();
  try {
    const small = f.icon("https://a.example/icon.png", 16, PNG);
    const mid = f.icon("https://a.example/icon.png", 32, PNG);
    const big = f.icon("https://a.example/icon.png", 64, PNG);
    for (const id of [small, mid, big]) f.link("https://a.example/page", id);
    f.link(
      "https://b.example/",
      f.icon("https://b.example/logo.svg", 65535, SVG),
    );
    f.link("https://c.example/", f.icon("https://c.example/x.ico", 32, HTML));
    f.link("https://d.example/", f.icon("data:image/png;base64,AAAA", 16, PNG));
    const icons = await sourceIcons("gecko", querier(f.db), [
      "https://a.example/page",
      "https://b.example/",
      "https://c.example/",
      "https://d.example/",
      "https://none.example/",
      "place:sort=8",
    ]);
    assertEquals(icons.get("https://a.example/page")?.type, "image/png");
    assertEquals(
      icons.get("https://a.example/page")?.iconUrl,
      "https://a.example/icon.png",
    );
    assertEquals(icons.get("https://b.example/")?.type, "image/svg+xml");
    // An HTML error page stored as an icon is not kept.
    assert(!icons.has("https://c.example/"));
    // An icon the page gave as data gets the address Places uses for those.
    assertEquals(
      icons.get("https://d.example/")?.iconUrl,
      "fake-favicon-uri:https://d.example/",
    );
    assert(!icons.has("https://none.example/"));
    assertEquals(icons.size, 3);
  } finally {
    f.db.close();
    Deno.removeSync(f.dir, { recursive: true });
  }
});

Deno.test("source icons (Firefox family): a site's root icon serves its pages, www or not, http or https", async () => {
  const f = geckoFavicons();
  try {
    f.icon("https://www.a.example/favicon.ico", 32, PNG, 1);
    f.icon("http://b.example:8080/favicon.ico", 16, PNG, 1);
    // Not a root icon: it serves no page by its address alone.
    f.icon("https://c.example/favicon.ico", 32, PNG, 0);
    const icons = await sourceIcons("gecko", querier(f.db), [
      "http://a.example/one",
      "https://www.a.example/two",
      "https://b.example:8080/x",
      "https://c.example/",
    ]);
    assertEquals(
      icons.get("http://a.example/one")?.iconUrl,
      "https://www.a.example/favicon.ico",
    );
    assert(icons.has("https://www.a.example/two"));
    assert(icons.has("https://b.example:8080/x"));
    assert(!icons.has("https://c.example/"));
  } finally {
    f.db.close();
    Deno.removeSync(f.dir, { recursive: true });
  }
});

Deno.test("source icons: many bookmarks are read in chunks, with a page cap and a size cap", async () => {
  const f = geckoFavicons();
  try {
    const id = f.icon("https://many.example/i.png", 32, PNG);
    const urls = Array.from(
      { length: 1000 },
      (_, i) => `https://many.example/p${i}`,
    );
    f.db.exec("BEGIN");
    for (const u of urls) f.link(u, id);
    f.db.exec("COMMIT");
    const big = new Uint8Array(4096);
    big.set(PNG);
    f.link(
      "https://big.example/",
      f.icon("https://big.example/i.png", 32, big),
    );
    let reads = 0;
    const q = querier(f.db);
    const counted = (s: string, p: Record<string, unknown>, c: string[]) => {
      reads++;
      assert(Object.keys(p).length <= 300, "a bounded IN list");
      return q(s, p, c);
    };
    const all = await sourceIcons("gecko", counted, urls);
    assertEquals(all.size, 1000);
    assert(reads >= 4, `reads ${reads}`);
    assertEquals(
      (await sourceIcons("gecko", q, urls, { maxPages: 10 })).size,
      10,
    );
    assertEquals(
      (await sourceIcons("gecko", q, ["https://big.example/"], {
        maxBytes: 1024,
      })).size,
      0,
    );
  } finally {
    f.db.close();
    Deno.removeSync(f.dir, { recursive: true });
  }
});

Deno.test("source icons (Chromium): Favicons' icon_mapping and bitmaps, best size", async () => {
  const t = tempDb("Favicons");
  try {
    t.db.exec(`
      CREATE TABLE favicons (id INTEGER PRIMARY KEY, url LONGVARCHAR NOT NULL, icon_type INTEGER DEFAULT 1);
      CREATE TABLE favicon_bitmaps (id INTEGER PRIMARY KEY, icon_id INTEGER NOT NULL,
        last_updated INTEGER DEFAULT 0, image_data BLOB, width INTEGER DEFAULT 0, height INTEGER DEFAULT 0,
        last_requested INTEGER DEFAULT 0);
      CREATE TABLE icon_mapping (id INTEGER PRIMARY KEY, page_url LONGVARCHAR NOT NULL, icon_id INTEGER);
    `);
    t.db.prepare(
      "INSERT INTO favicons (id, url) VALUES (1, 'https://a.example/favicon.ico')",
    ).run();
    t.db.prepare(
      "INSERT INTO favicon_bitmaps (icon_id, image_data, width) VALUES (1, ?, 16)",
    ).run(PNG);
    t.db.prepare(
      "INSERT INTO favicon_bitmaps (icon_id, image_data, width) VALUES (1, ?, 32)",
    ).run(PNG);
    t.db.prepare(
      "INSERT INTO favicons (id, url) VALUES (2, 'https://b.example/x.ico')",
    ).run();
    t.db.prepare(
      "INSERT INTO favicon_bitmaps (icon_id, image_data, width) VALUES (2, ?, 16)",
    ).run(HTML);
    t.db.prepare(
      "INSERT INTO icon_mapping (page_url, icon_id) VALUES ('https://a.example/', 1)",
    ).run();
    t.db.prepare(
      "INSERT INTO icon_mapping (page_url, icon_id) VALUES ('https://a.example/deep', 1)",
    ).run();
    t.db.prepare(
      "INSERT INTO icon_mapping (page_url, icon_id) VALUES ('https://b.example/', 2)",
    ).run();
    const icons = await sourceIcons("chromium", querier(t.db), [
      "https://a.example/",
      "https://a.example/deep",
      "https://b.example/",
    ]);
    assertEquals([...icons.keys()].sort(), [
      "https://a.example/",
      "https://a.example/deep",
    ]);
    assertEquals(icons.get("https://a.example/")?.type, "image/png");
    // An unknown family reads nothing.
    assertEquals(
      (await sourceIcons("safari" as "gecko", querier(t.db), [
        "https://a.example/",
      ])).size,
      0,
    );
  } finally {
    t.db.close();
    Deno.removeSync(t.dir, { recursive: true });
  }
});

Deno.test("storedIcon and rootIconUrls", () => {
  assertEquals(
    storedIcon("https://a.example/i", null, "https://a.example/"),
    null,
  );
  assertEquals(
    storedIcon("https://a.example/i", [], "https://a.example/"),
    null,
  );
  assertEquals(
    storedIcon("https://a.example/i", Array.from(PNG), "https://a.example/")
      ?.type,
    "image/png",
  );
  assertEquals(rootIconUrls("about:blank"), []);
  assertEquals(rootIconUrls("https://a.example/x"), [
    "https://a.example/favicon.ico",
    "https://www.a.example/favicon.ico",
    "http://a.example/favicon.ico",
    "http://www.a.example/favicon.ico",
  ]);
  assert(
    rootIconUrls("http://www.a.example:81/").includes(
      "https://a.example:81/favicon.ico",
    ),
  );
});

Deno.test("iconOrigins: https first, then http; www only for two-label hosts", () => {
  assertEquals(iconOrigins("http://example.com"), [
    "https://example.com",
    "http://example.com",
    "https://www.example.com",
    "http://www.example.com",
  ]);
  assertEquals(iconOrigins("https://www.example.com"), [
    "https://www.example.com",
    "http://www.example.com",
    "https://example.com",
    "http://example.com",
  ]);
  // A host with a subdomain gets no www form.
  for (
    const host of [
      "accounts.zalando.com",
      "nitinyadav00.github.io",
      "ww1.cpasmieux.homes",
    ]
  ) {
    const list = iconOrigins(`https://${host}`);
    assertEquals(list, [`https://${host}`, `http://${host}`]);
    assert(!list.some((o) => o.includes("www.")));
  }
  assertEquals(iconOrigins("http://127.0.0.1:8000"), ["http://127.0.0.1:8000"]);
  assertEquals(iconOrigins("https://intranet"), ["https://intranet"]);
  assertEquals(iconOrigins("ftp://example.com"), []);
});

Deno.test("the finder follows checked redirects and is exempt from HTTPS-Only", () => {
  const finder = read("chrome", "modules", "HuneIconFinder.sys.mjs");
  assert(!/redirect:\s*"manual"/.test(finder), "redirects are followed");
  assert(/asyncOnChannelRedirect/.test(finder), "each redirect is checked");
  assert(/HTTPS_ONLY_EXEMPT/.test(finder), "exempt from HTTPS-Only");
  assert(/LOAD_ANONYMOUS/.test(finder), "no cookies");
  assert(/iconOrigins\(/.test(finder), "the host forms come from iconOrigins");
});

Deno.test("the import copies the source's icons before asking the network", () => {
  const page = read("chrome", "pages", "import.js");
  assert(
    /files\.push\("favicons\.sqlite"\)/.test(page),
    "favicons.sqlite is copied",
  );
  assert(
    /copySourceIcons\(PathUtils\.join\(tmp, "favicons\.sqlite"\), "gecko"\)/
      .test(page),
    "Firefox-family icons are copied",
  );
  assert(
    /copySourceIcons\(PathUtils\.join\(tmp, "Favicons"\), "chromium"\)/.test(
      page,
    ),
    "Chromium icons are copied",
  );
  const icons = read("chrome", "modules", "HuneImportIcons.sys.mjs");
  assert(/async copyFromSource\(/.test(icons));
  assert(/readOnly: true/.test(icons), "the copy is opened read-only");
  // Never a page or an icon address in the console.
  assert(!/console\.\w+\([^)]*\b(page|iconUrl|urls)\b/.test(icons));
});

Deno.test("fetchIcons counts an icon not kept as an error, by name", async () => {
  const sites = sitesOf(
    Array.from({ length: 6 }, (_, i) => `https://s${i}.example/p`),
  );
  const r = await fetchIcons(sites, {
    load: (s: { origin: string }) =>
      Promise.resolve(s.origin.includes("s5") ? null : { dataUrl: "data:x" }),
    save: (s: { origin: string }) => {
      if (s.origin.includes("s1")) {
        const e = new Error("refused");
        e.name = "NS_ERROR_NOT_AVAILABLE";
        return Promise.reject(e);
      }
      return Promise.resolve();
    },
  });
  assertEquals(r, {
    done: 6,
    saved: 4,
    errors: 1,
    errorNames: ["NS_ERROR_NOT_AVAILABLE"],
    cancelled: false,
  });
});

Deno.test("saveForSite: the page seen must take the icon, the home page may refuse it", async () => {
  const site = { origin: "http://127.0.0.1:9", url: "http://127.0.0.1:9/a" };
  const asked: string[] = [];
  const n = await saveForSite(site, (page: string) => {
    asked.push(page);
    return page.endsWith("/a")
      ? Promise.resolve()
      : Promise.reject(new Error("not in Places"));
  });
  assertEquals(n, 1);
  assertEquals(asked, ["http://127.0.0.1:9/a", "http://127.0.0.1:9/"]);
  let threw = false;
  try {
    await saveForSite(site, () => Promise.reject(new Error("refused")));
  } catch {
    threw = true;
  }
  assert(threw, "a page that refuses its icon is an error");
  assertEquals(
    await saveForSite({
      origin: "https://a.example",
      url: "https://a.example/",
    }, () => Promise.resolve()),
    1,
  );
});

Deno.test("favicons-auto QA: saved 0 or an error fails the check", () => {
  assertEquals(faviconsAutoVerdict({ done: 2, saved: 2, errors: 0 }, 2), null);
  assert(faviconsAutoVerdict({ done: 2, saved: 0, errors: 0 }, 2));
  assert(
    faviconsAutoVerdict({ done: 2, saved: 1, errors: 1, errorNames: ["X"] }, 2),
  );
  assert(faviconsAutoVerdict({ done: 1, saved: 1 }, 2));
  assert(faviconsAutoVerdict(null, 2));
});
