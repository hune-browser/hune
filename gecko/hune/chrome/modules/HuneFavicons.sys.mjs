// SPDX-License-Identifier: MPL-2.0
//
// "Fetch icons" on Hune's bookmarks and history pages: after an import the
// sites carry no icon until they are visited. This asks each site once for
// its /favicon.ico, with no cookies, no referrer and a few requests at a
// time, only when the user presses the button, and stores the answer in
// Places. The page offers it (hune/chrome/pages/favicons.js); nothing runs
// by itself.

import {
  CONCURRENCY,
  fetchIcons,
  MAX_ICON_BYTES,
  sitesOf,
} from "resource://hune-modules/HuneFaviconsCore.mjs";

const { PlacesUtils } = ChromeUtils.importESModule(
  "resource://gre/modules/PlacesUtils.sys.mjs",
);

const TIMEOUT_MS = 6000;

async function hasIcon(url) {
  try {
    return Boolean(
      await PlacesUtils.favicons.getFaviconForPage(Services.io.newURI(url)),
    );
  } catch (_) {
    return false;
  }
}

/** The sites of the places Hune knows that have no icon yet. */
export async function missing() {
  const db = await PlacesUtils.promiseDBConnection();
  const rows = await db.executeCached(
    `SELECT url FROM moz_places
     WHERE url LIKE :web AND (foreign_count > 0 OR visit_count > 0)
     ORDER BY frecency DESC LIMIT 20000`,
    { web: "http%" },
  );
  const sites = sitesOf(rows.map((r) => r.getResultByName("url")));
  const out = [];
  for (const site of sites) {
    if (await hasIcon(site.url) || await hasIcon(site.origin + "/")) continue;
    out.push(site);
  }
  return out;
}

function toDataUrl(bytes, mime) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

async function load(site, outer) {
  const iconUrl = site.origin + "/favicon.ico";
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  outer?.addEventListener("abort", () => stop.abort(), { once: true });
  try {
    const res = await fetch(iconUrl, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      signal: stop.signal,
    });
    const mime = (res.headers.get("content-type") ?? "").split(";")[0].trim();
    if (!res.ok || !mime.startsWith("image/")) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (!bytes.length || bytes.length > MAX_ICON_BYTES) return null;
    return { iconUrl, dataUrl: toDataUrl(bytes, mime) };
  } finally {
    clearTimeout(timer);
  }
}

async function save(site, icon) {
  const icons = Services.io.newURI(icon.iconUrl);
  for (const page of new Set([site.url, site.origin + "/"])) {
    await PlacesUtils.favicons.setFaviconForPage(
      Services.io.newURI(page),
      icons,
      Services.io.newURI(icon.dataUrl),
    );
  }
}

/** Fetches the icons of `sites`; `signal` cancels. See fetchIcons(). */
export function fetchAll(sites, onProgress, signal) {
  return fetchIcons(sites, {
    load: (site) => load(site, signal),
    save,
    onProgress,
    signal,
    concurrency: CONCURRENCY,
  });
}
