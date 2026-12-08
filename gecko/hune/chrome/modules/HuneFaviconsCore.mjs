// SPDX-License-Identifier: MPL-2.0
//
// The logic of "Fetch icons" (hune/chrome/modules/HuneFavicons.sys.mjs) that
// needs no browser: which sites to ask, and the polite loop that asks them
// (a few at a time, one answer per site, stop on cancel). Plain functions,
// so the host tests (hune/favicons_test.ts) run the same file.

/** A site's icon above this many bytes is not kept. */
export const MAX_ICON_BYTES = 256 * 1024;
/** Sites asked in one run, most visited first. */
export const MAX_ORIGINS = 3000;
/** Sites asked at the same time. */
export const CONCURRENCY = 3;

/**
 * The web sites of `urls`, once each and in the order they first appear,
 * as { origin, url } (url: the first page seen on that site). Anything that
 * is not http or https is left out.
 *
 * @param {Iterable<string>} urls
 * @param {number} [max]
 * @returns {{ origin: string, url: string }[]}
 */
export function sitesOf(urls, max = MAX_ORIGINS) {
  const seen = new Map();
  for (const raw of urls) {
    let u;
    try {
      u = new URL(raw);
    } catch (_) {
      continue;
    }
    if (u.protocol !== "https:" && u.protocol !== "http:") continue;
    if (!seen.has(u.origin)) seen.set(u.origin, { origin: u.origin, url: raw });
    if (seen.size >= max) break;
  }
  return [...seen.values()];
}

/**
 * Asks each site for its icon. `load(site)` returns what to keep or null,
 * `save(site, icon)` keeps it. At most `concurrency` sites at a time;
 * `onProgress({ done, total, saved })` after each answer; `signal.aborted`
 * stops before the next site. A site that gives no icon (load resolves to
 * null or throws) is only not saved; an icon found but not kept (save
 * throws) is counted in `errors`, with its error's name in `errorNames`
 * (names only: never an address).
 * Returns { done, saved, errors, errorNames, cancelled }.
 *
 * @typedef {{ origin: string, url: string }} Site
 * @param {Site[]} sites
 * @param {{
 *   load: (site: Site) => Promise<unknown>,
 *   save: (site: Site, icon: unknown) => Promise<void>,
 *   onProgress?: (p: { done: number, total: number, saved: number }) => void,
 *   signal?: AbortSignal,
 *   concurrency?: number,
 * }} options
 * @returns {Promise<{ done: number, saved: number, errors: number,
 *   errorNames: string[], cancelled: boolean }>}
 */
export async function fetchIcons(
  sites,
  { load, save, onProgress = () => {}, signal, concurrency = CONCURRENCY },
) {
  let next = 0;
  let done = 0;
  let saved = 0;
  let errors = 0;
  const errorNames = new Set();
  const worker = async () => {
    while (!signal?.aborted && next < sites.length) {
      const site = sites[next++];
      let icon = null;
      try {
        icon = await load(site);
      } catch (_) {
        // A site that does not answer keeps its letter or globe.
      }
      if (icon && !signal?.aborted) {
        try {
          await save(site, icon);
          saved++;
        } catch (e) {
          errors++;
          errorNames.add(String(/** @type {any} */ (e)?.name ?? "Error"));
        }
      }
      done++;
      onProgress({ done, total: sites.length, saved });
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(concurrency, sites.length) }, worker),
  );
  return {
    done,
    saved,
    errors,
    errorNames: [...errorNames],
    cancelled: Boolean(signal?.aborted),
  };
}

/**
 * Stores one icon for a site: on the page seen (`site.url`, a page Places
 * holds), then on the site's home page, which Places may not hold and may
 * refuse. Resolves to the number of pages that took it; throws the page's
 * own error when the page itself refused it, so the caller counts it.
 *
 * @param {{ origin: string, url: string }} site
 * @param {(page: string) => Promise<void>} setFor
 */
export async function saveForSite(site, setFor) {
  await setFor(site.url);
  let n = 1;
  const home = site.origin + "/";
  if (home !== site.url) {
    try {
      await setFor(home);
      n++;
    } catch (_) { /* the home page is not one Places keeps */ }
  }
  return n;
}

/** The background pass (RC6, D2): at most this many sites per run. */
export const AUTO_BATCH = 200;
/** And at most once in this long (a site that did not answer tries again). */
export const AUTO_INTERVAL_MS = 24 * 60 * 60 * 1000;

/**
 * Whether the background pass runs now: on, and the last run is older than
 * AUTO_INTERVAL_MS (or in the future: a clock put back).
 * @param {boolean} enabled
 * @param {number} last  ms since the epoch, 0 for never
 * @param {number} now
 * @returns {boolean}
 */
export function autoRunDue(enabled, last, now) {
  if (!enabled) return false;
  if (!last || last > now) return true;
  return now - last >= AUTO_INTERVAL_MS;
}
