// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck
//
// The parts of the importer (pages/import.js) that need no browser API, so
// they are tested on the host (hune/import_test.ts): the history in chunks,
// the extensions of a Firefox-family or Chromium profile, and the passwords
// step that never opens a file picker on its own. Everything read here is
// secret-adjacent: nothing is logged.

export const HISTORY_DAYS_DEFAULT = 90;
export const HISTORY_PAGE_ROWS = 4000;
export const MAX_VISITS_PER_PAGE = 20;
const INSERT_BATCH = 500;

/** Microseconds (the unit of Places) of the oldest visit to import; 0 for all. */
export function historySince(days, now = Date.now()) {
  if (days === null || days === undefined || days === Infinity) return 0;
  return (now - days * 864e5) * 1000;
}

const VALID_URL = /^(https?|ftp):/i;

/**
 * Imports the visits of a source's history without ever holding the whole
 * of it: it asks for `HISTORY_PAGE_ROWS` rows at a time, newest first,
 * inserts them in batches and gives the thread back (`yieldNow`) between
 * every step, so the interface keeps drawing.
 *
 *  - fetchRows(since, after, limit): [{ id, url, title, date, type }], in
 *    the order (date, id) descending, date in microseconds, strictly after
 *    the cursor `after` = { date, id } in that order. Paging on the pair
 *    keeps every visit, even when several share the date at a page's edge.
 *  - insertMany(pages) / insert(page): Places' history insertion.
 *  - transitions: the valid visit types and the one to use for the others.
 *  - onProgress(addedSoFar)
 * Resolves to the number of pages added.
 */
/** @param {{ days?: number | null, onProgress?: (n: number) => void, [k: string]: any }} options */
export async function importHistory({
  days = HISTORY_DAYS_DEFAULT,
  now = Date.now(),
  fetchRows,
  insertMany,
  insert,
  transitions,
  yieldNow = () => new Promise((r) => setTimeout(r, 0)),
  onProgress = () => {},
}) {
  const since = historySince(days, now);
  const valid = new Set(Object.values(transitions.all));
  const seen = new Map();
  const counted = new Set();
  let after = { date: Number.MAX_SAFE_INTEGER, id: Number.MAX_SAFE_INTEGER };
  let added = 0;
  for (;;) {
    const rows = await fetchRows(since, after, HISTORY_PAGE_ROWS);
    if (!rows.length) break;
    const pages = new Map();
    for (const r of rows) {
      const url = r.url;
      if (!VALID_URL.test(url) || url.length > 65536 || !URL.canParse(url)) {
        continue;
      }
      const n = seen.get(url) ?? 0;
      if (n >= MAX_VISITS_PER_PAGE) continue;
      seen.set(url, n + 1);
      let page = pages.get(url);
      if (!page) {
        page = { url, title: r.title ?? undefined, visits: [] };
        pages.set(url, page);
      }
      page.visits.push({
        date: new Date(Math.min(Math.floor(r.date / 1000), now)),
        transition: valid.has(r.type) ? r.type : transitions.link,
      });
    }
    const list = [...pages.values()];
    for (let i = 0; i < list.length; i += INSERT_BATCH) {
      const batch = list.slice(i, i + INSERT_BATCH);
      try {
        await insertMany(batch);
        for (const page of batch) {
          if (!counted.has(page.url)) counted.add(page.url);
        }
        added = counted.size;
      } catch (_) {
        // One bad page rejects its whole batch: put them in one by one.
        for (const page of batch) {
          try {
            await insert(page);
            counted.add(page.url);
            added = counted.size;
          } catch (_) { /* skipped */ }
        }
      }
      onProgress(added);
      await yieldNow();
    }
    const last = rows[rows.length - 1];
    after = { date: last.date, id: last.id };
    if (rows.length < HISTORY_PAGE_ROWS) break;
    await yieldNow();
  }
  return added;
}

// ---------------------------------------------------------- extensions

const AMO_HOSTS = new Set(["addons.mozilla.org", "addons.cdn.mozilla.net"]);

/**
 * The extensions a Firefox-family profile's extensions.json lists that the
 * user installed (not the browser's own, not themes, not disabled ones):
 * [{ id, name }].
 */
export function firefoxExtensions(jsonText) {
  let data;
  try {
    data = JSON.parse(jsonText);
  } catch (_) {
    return [];
  }
  const out = [];
  const seen = new Set();
  for (const a of Array.isArray(data?.addons) ? data.addons : []) {
    if (a?.type !== "extension" || a.location !== "app-profile") continue;
    if (a.userDisabled || a.hidden || a.temporary) continue;
    const id = typeof a.id === "string" ? a.id : "";
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const name = a.defaultLocale?.name || a.name || id;
    out.push({ id, name: String(name) });
  }
  return out.sort((x, y) => x.name.localeCompare(y.name));
}

/** The addons.mozilla.org API address of an extension, by its id. */
export function amoApiUrl(id) {
  return `https://addons.mozilla.org/api/v5/addons/addon/${
    encodeURIComponent(id)
  }/`;
}

/** True for an https address on addons.mozilla.org or its CDN. */
export function isAmoUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && AMO_HOSTS.has(u.hostname);
  } catch (_) {
    return false;
  }
}

/** The .xpi address in an AMO API answer, or null if it is not from AMO. */
export function amoPackageUrl(answer) {
  const url = answer?.current_version?.file?.url;
  return typeof url === "string" && isAmoUrl(url) ? new URL(url).href : null;
}

// Installing the ticked extensions (HuneImportExtensions.sys.mjs runs this).
const XPI_MIME = "application/x-xpinstall";

/**
 * "installed", "already", "unavailable" (not on addons.mozilla.org),
 * "refused" (an address outside addons.mozilla.org), "mismatch" (the
 * package is another add-on: cancelled), "cancelled" (the user said no in
 * the panel) or "failed".
 *
 * deps: AddonManager, fetch, browser (the tab that shows the panel) and
 * principal (the installing principal).
 */
export async function installOne(id, deps) {
  if (await deps.AddonManager.getAddonByID(id)) return "already";

  const res = await deps.fetch(amoApiUrl(id), { credentials: "omit" });
  if (!res.ok) return "unavailable";
  if (!isAmoUrl(res.url)) return "refused";
  const packageUrl = amoPackageUrl(await res.json());
  if (!packageUrl) return "unavailable";

  // The package address may redirect (to the CDN): follow it here and keep
  // the final address, which has to be Mozilla's too.
  const head = await deps.fetch(packageUrl, {
    method: "HEAD",
    credentials: "omit",
  });
  if (!head.ok) return "unavailable";
  if (!isAmoUrl(head.url)) return "refused";

  const install = await deps.AddonManager.getInstallForURL(head.url, {
    telemetryInfo: { source: "hune-import" },
  });
  if (!install) return "failed";

  return await new Promise((resolve) => {
    let mismatch = false;
    const cancelled = () => resolve(mismatch ? "mismatch" : "cancelled");
    install.addListener({
      // The add-on is known once downloaded, before the panel and before
      // anything is installed.
      onDownloadEnded(inst) {
        if (inst.addon?.id !== id) {
          mismatch = true;
          inst.cancel();
        }
      },
      onDownloadCancelled: cancelled,
      onInstallCancelled: cancelled,
      onDownloadFailed: () => resolve("failed"),
      onInstallFailed: () => resolve(mismatch ? "mismatch" : "failed"),
      onInstallEnded: () => resolve("installed"),
    });
    deps.AddonManager.installAddonFromWebpage(
      XPI_MIME,
      deps.browser,
      deps.principal,
      install,
    );
  });
}

/**
 * A Chromium extension's display name from its manifest and, when the name
 * is a message key (__MSG_appName__), its _locales/<lang>/messages.json.
 * Null when it has no readable name or is a theme.
 */
export function chromiumExtensionName(manifest, messages) {
  if (!manifest || typeof manifest !== "object" || manifest.theme) return null;
  const raw = manifest.name;
  if (typeof raw !== "string") return null;
  const m = /^__MSG_(.+)__$/.exec(raw);
  if (!m) return raw.trim() || null;
  if (!messages || typeof messages !== "object") return null;
  const key = Object.keys(messages).find((k) =>
    k.toLowerCase() === m[1].toLowerCase()
  );
  const text = key ? messages[key]?.message : null;
  return typeof text === "string" && text.trim() ? text.trim() : null;
}

/** Names, sorted and without doubles. */
export function uniqueNames(names) {
  return [...new Set(names.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

// ---------------------------------------------------------- progress

/**
 * The state a row of the import shows for a step's report: `ok` is null
 * while it runs, "skipped", true or false.
 */
export function rowState(ok) {
  if (ok === null) return "running";
  if (ok === "skipped") return "skipped";
  return ok ? "done" : "failed";
}

/**
 * The last line of an import, from its rows ({ state, count }): the items
 * that came in (the counted ones), the steps that failed, the steps done,
 * and whether any row is still waiting or running.
 */
export function summarize(rows) {
  let items = 0;
  let failed = 0;
  let done = 0;
  let open = 0;
  for (const r of rows) {
    if (r.state === "done") {
      done++;
      if (Number.isFinite(r.count)) items += r.count;
    } else if (r.state === "failed") failed++;
    else if (r.state === "waiting" || r.state === "running") open++;
  }
  return { items, failed, done, open };
}

// ---------------------------------------------------------- passwords

/**
 * The passwords that come from a CSV export. Building it opens nothing:
 * the step starts as "skipped" and the picker opens only when the user
 * clicks the button that calls `choose()`.
 *
 *  - pick(): path of the chosen file, or null if none was chosen.
 *  - importCsv(path): { added, updated }
 *  - report(kind, state, detail): state is "skipped", null (running), true
 *    or false.
 */
export function createPasswordStep({ pick, importCsv, report, text }) {
  report("passwords", "skipped", text.skipped);
  return {
    async choose() {
      const path = await pick();
      if (!path) {
        report("passwords", "skipped", text.skipped);
        return null;
      }
      report("passwords", null);
      try {
        const r = await importCsv(path);
        report("passwords", true, r.added + r.updated);
        return { path, ...r };
      } catch (_) {
        report("passwords", false, text.unreadable);
        return null;
      }
    },
  };
}

// ---------------------------------------------------------- favicons

export const ICON_MAX_BYTES = 256 * 1024;
// Part of the import itself (RC6, A3): many sites at once, no pause between
// them; each site has short timeouts (HuneIconFinder.sys.mjs).
export const ICON_CONCURRENCY = 12;
export const ICON_GAP_MS = 0;

/** Tests only: lets the icon requests reach this machine's own servers. */
export const ALLOW_LOCAL_ICONS_PREF = "hune.test.allowLocalIcons";

/**
 * Whether a host may be asked for an icon: a name on the public web or a
 * public address. Never this machine, a private or link-local address, a
 * one-label (intranet) name, or `.local`, `.internal`, `.lan`, `.localhost`
 * and `.home.arpa` names: a bookmark must not make the browser send a
 * request into the user's own network.
 */
export function isPublicHost(hostname) {
  const host = String(hostname).toLowerCase().replace(/\.$/, "");
  if (!host || host.includes(":") || host.startsWith("[")) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const [a, b] = host.split(".").map(Number);
    return !(
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  if (!host.includes(".")) return false;
  return !/(^|\.)(localhost|local|internal|lan|home\.arpa|intranet|corp)$/
    .test(host);
}

/**
 * A response's body, at most `max` bytes: refused at once when its
 * content-length is larger, and cut off (null) as soon as the stream goes
 * past the limit, so a huge answer is never held in memory.
 * Resolves to { bytes, type } or null.
 */
export async function readBounded(res, max = ICON_MAX_BYTES) {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) {
    await res.body?.cancel();
    return null;
  }
  if (!res.body) return null;
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  if (!size) return null;
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.byteLength;
  }
  return { bytes, type: res.headers.get("content-type") ?? "" };
}

/** setTimeout and clearTimeout: the modules' global has neither. */
function timers() {
  return typeof ChromeUtils === "undefined"
    ? globalThis
    : ChromeUtils.importESModule("resource://gre/modules/Timer.sys.mjs");
}

/**
 * An abort signal that fires after `ms`, or when `parent` aborts. Not
 * AbortSignal.timeout: it needs a window, and the modules have none.
 * Call done() when the request is over.
 */
export function withTimeout(ms, parent) {
  const { setTimeout, clearTimeout } = timers();
  const control = new AbortController();
  const timer = setTimeout(() => control.abort(), ms);
  if (parent?.aborted) control.abort();
  else parent?.addEventListener("abort", () => control.abort(), { once: true });
  return { signal: control.signal, done: () => clearTimeout(timer) };
}

/** `data:` address of an icon's bytes. */
export function dataUrlOf(bytes, type) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return `data:${type.split(";")[0]};base64,${btoa(binary)}`;
}

/**
 * The icons a page declares: its <link rel="icon">, "shortcut icon" and
 * "apple-touch-icon" tags, as absolute addresses, the best first (an SVG, then
 * the size nearest 32 pixels, an Apple touch icon last). Only http and https.
 * Reads tags with a pattern, not a parser: the answer is untrusted text and
 * nothing of it is run.
 *
 * @param {string} html
 * @param {string} base the page's address
 * @returns {string[]}
 */
export function parseIconLinks(html, base) {
  const found = [];
  for (const tag of String(html).matchAll(/<link\b[^>]*>/gi)) {
    const attr = (name) =>
      tag[0].match(new RegExp(String.raw`\b${name}\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))`, "i"))
        ?.slice(1).find((v) => v !== undefined);
    const rel = (attr("rel") ?? "").toLowerCase().split(/\s+/);
    const touch = rel.includes("apple-touch-icon") ||
      rel.includes("apple-touch-icon-precomposed");
    if (!touch && !rel.includes("icon")) continue;
    const href = attr("href");
    if (!href || /^data:/i.test(href)) continue;
    let url;
    try {
      url = new URL(href.replace(/&amp;/g, "&"), base);
    } catch (_) {
      continue;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") continue;
    const size = Number((attr("sizes") ?? "").match(/(\d+)x\d+/i)?.[1]) || 0;
    const svg = /\.svg($|\?)/i.test(url.pathname) ||
      /svg/i.test(attr("type") ?? "");
    // Lower is better.
    const rank = touch ? 3000 + Math.abs(size - 180) : svg ? 0 : size
      ? 1000 + Math.abs(size - 32)
      : 2000;
    found.push([rank, url.href]);
  }
  found.sort((a, b) => a[0] - b[0]);
  return [...new Set(found.map((x) => x[1]))];
}

/**
 * The kind of image in these bytes, or null when they are not one an icon
 * may be (an HTML error page served with a 200 is the usual case). Servers
 * send icons as application/octet-stream or text/plain often enough that the
 * declared type is not trusted.
 */
export function sniffImage(bytes) {
  const b = bytes;
  const at = (i, ...v) => v.every((x, k) => b[i + k] === x);
  if (b.length < 4) return null;
  if (at(0, 0, 0, 1, 0) || at(0, 0, 0, 2, 0)) return "image/x-icon";
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return "image/gif";
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  if (at(0, 0x42, 0x4d)) return "image/bmp";
  const head = new TextDecoder().decode(b.subarray(0, 512)).toLowerCase();
  if (/<svg[\s>]/.test(head) && !/<html[\s>]/.test(head)) return "image/svg+xml";
  return null;
}

/**
 * Whether a redirect from one icon address to another stays on the same
 * site: the same host (with or without "www."), the same port or the
 * scheme's default one (http to https). Any other target could lead anywhere
 * (a tracker, this machine's network), so it is not followed.
 */
export function sameSiteRedirect(from, to) {
  let a, b;
  try {
    a = new URL(from);
    b = new URL(to);
  } catch (_) {
    return false;
  }
  if (b.protocol !== "https:" && b.protocol !== "http:") return false;
  const host = (u) => u.hostname.toLowerCase().replace(/^www\./, "");
  if (host(a) !== host(b)) return false;
  return a.port === b.port ||
    b.port === "" || b.port === (b.protocol === "https:" ? "443" : "80");
}

/**
 * The addresses to try for a site, in order: what the site's own page
 * declares, then the conventional files. At most `max`.
 */
export function iconCandidates(origin, declared = [], max = 5) {
  return [
    ...new Set([
      ...declared,
      `${origin}/favicon.ico`,
      `${origin}/apple-touch-icon.png`,
    ]),
  ].slice(0, max);
}

/**
 * Imported bookmarks arrive without icons. The pages to give one to, per
 * site: public web addresses only (see isPublicHost; `allowLocal` is for
 * tests), grouped by origin so each site is asked once.
 */
export function iconTargets(urls, { allowLocal = false } = {}) {
  const byOrigin = new Map();
  for (const url of urls) {
    let u;
    try {
      u = new URL(url);
    } catch (_) {
      continue;
    }
    if (u.protocol !== "https:" && u.protocol !== "http:") continue;
    if (!allowLocal && !isPublicHost(u.hostname)) continue;
    if (!byOrigin.has(u.origin)) byOrigin.set(u.origin, []);
    byOrigin.get(u.origin).push(u.href);
  }
  return [...byOrigin].map(([origin, pages]) => ({ origin, pages }));
}

/**
 * Asks each site once for its icon (`fetchOne(target)`, true when an icon
 * was stored), many at a time, and stops at once when the signal aborts.
 * `targets` (from iconTargets) replaces `urls` for a retry of given sites;
 * `onResult(target, ok)` reports each site. Resolves to
 * { total, found, failed, cancelled }.
 *
 * @param {{ urls?: string[], targets?: { origin: string, pages: string[] }[],
 *   fetchOne: Function, signal?: AbortSignal, onProgress?: Function,
 *   onResult?: Function, concurrency?: number, gapMs?: number,
 *   wait?: Function, allowLocal?: boolean }} options
 */
export async function fetchIcons({
  urls = [],
  targets: given,
  fetchOne,
  signal,
  onProgress,
  onResult,
  concurrency = ICON_CONCURRENCY,
  gapMs = ICON_GAP_MS,
  wait = (ms) => new Promise((r) => timers().setTimeout(r, ms)),
  allowLocal = false,
}) {
  const targets = given ?? iconTargets(urls, { allowLocal });
  const out = { total: targets.length, found: 0, failed: 0, cancelled: false };
  let next = 0;
  async function worker() {
    while (next < targets.length) {
      if (signal?.aborted) {
        out.cancelled = true;
        return;
      }
      const target = targets[next++];
      let ok = false;
      try {
        ok = Boolean(await fetchOne(target));
      } catch (_) {
        if (signal?.aborted) {
          out.cancelled = true;
          return;
        }
      }
      if (ok) out.found++;
      else out.failed++;
      onResult?.(target, ok);
      onProgress?.({ done: out.found + out.failed, total: out.total });
      if (gapMs) await wait(gapMs);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, targets.length) }, worker),
  );
  if (signal?.aborted && out.found + out.failed < out.total) {
    out.cancelled = true;
  }
  return out;
}

/**
 * The count of an import's icon pass, per site (RC6, A2): one total (the
 * sites of the import, fixed when the pass starts), a site found or failed
 * once, so "done" never goes above the total. A retry asks every site that
 * is not found (failed, or never reached when the pass was stopped) and
 * puts them back to pending first.
 */
export function createIconTally() {
  /** origin -> "pending" | "found" | "failed" */
  const state = new Map();
  return {
    add(origins) {
      for (const o of origins) if (!state.has(o)) state.set(o, "pending");
    },
    set(origin, ok) {
      if (state.has(origin)) state.set(origin, ok ? "found" : "failed");
    },
    /** The sites to ask again, set back to pending. */
    retry() {
      const out = [];
      for (const [o, s] of state) {
        if (s === "found") continue;
        state.set(o, "pending");
        out.push(o);
      }
      return out;
    },
    counts() {
      let found = 0;
      let failed = 0;
      for (const s of state.values()) {
        if (s === "found") found++;
        else if (s === "failed") failed++;
      }
      const total = state.size;
      return { total, found, failed, done: found + failed, pending: total - found - failed };
    },
  };
}
