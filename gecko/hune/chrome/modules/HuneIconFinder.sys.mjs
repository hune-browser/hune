// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck
//
// Finds the icon of a site, for the two "Fetch icons" offers (the import
// step, HuneImportIcons.sys.mjs, and the bookmarks and history pages,
// HuneFavicons.sys.mjs). A site was asked for /favicon.ico only, which fails
// for the many sites that declare their icon in the page (a PNG or SVG on a
// CDN), serve it under www. or over https only, or send it with a wrong type.
//
// Per site, in order: the home page's <link rel="icon"> tags, then
// /favicon.ico, then /apple-touch-icon.png; and, when none of that works, the
// same on the https and the www / non-www form of the host. What a bookmark
// may make the browser do stays limited, as before: only public web hosts
// (never this machine, a private or link-local address or a `.local` name),
// no cookie and no referrer, no redirect followed (only the variants above
// are tried, so a redirect cannot lead anywhere), three seconds per request
// and seven per site, every answer read through a byte limit and
// accepted only when its bytes are an image.

import {
  ICON_MAX_BYTES,
  iconCandidates,
  isPublicHost,
  parseIconLinks,
  sniffImage,
  withTimeout,
} from "resource://hune-modules/HuneImportCore.mjs";

// Short (RC6, A3): a site that has not answered in a few seconds is counted
// as failed and can be asked again; the import never waits on it.
const TIMEOUT_MS = 3000;
const SITE_BUDGET_MS = 7000;
const PAGE_MAX_BYTES = 128 * 1024;
const MAX_CANDIDATES = 5;

/** Other forms of the same site, tried only when the first one gave nothing. */
function variants(origin) {
  let u;
  try {
    u = new URL(origin);
  } catch (_) {
    return [];
  }
  // An address, a one-label name or a site on its own port is left as it is.
  if (u.port || !u.hostname.includes(".") || /^[\d.]+$/.test(u.hostname)) {
    return [];
  }
  const alt = u.hostname.startsWith("www.")
    ? u.hostname.slice(4)
    : `www.${u.hostname}`;
  return [
    ...(u.protocol === "http:" ? [`https://${u.hostname}`] : []),
    `https://${alt}`,
    `http://${alt}`,
  ].filter((o) => o !== u.origin);
}

async function readUpTo(res, max) {
  if (!res.body) return null;
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  while (size < max) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  await reader.cancel().catch(() => {});
  const bytes = new Uint8Array(Math.min(size, max));
  let at = 0;
  for (const c of chunks) {
    const part = c.subarray(0, bytes.length - at);
    bytes.set(part, at);
    at += part.length;
  }
  return bytes;
}

async function get(url, { signal, allowLocal }, read) {
  let u;
  try {
    u = new URL(url);
  } catch (_) {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (!allowLocal && !isPublicHost(u.hostname)) return null;
  const limit = withTimeout(TIMEOUT_MS, signal);
  try {
    const res = await fetch(url, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "manual",
      signal: limit.signal,
    });
    if (!res.ok) return null;
    return await read(res);
  } catch (_) {
    if (signal?.aborted) throw new DOMException("aborted", "AbortError");
    return null;
  } finally {
    limit.done();
  }
}

async function declaredIcons(origin, opts) {
  const home = `${origin}/`;
  const html = await get(home, opts, async (res) => {
    if (!/html/i.test(res.headers.get("content-type") ?? "")) return null;
    const bytes = await readUpTo(res, PAGE_MAX_BYTES);
    return bytes ? new TextDecoder().decode(bytes) : null;
  });
  return html ? parseIconLinks(html, home) : [];
}

async function tryOrigin(origin, opts) {
  const declared = await declaredIcons(origin, opts);
  for (const url of iconCandidates(origin, declared, MAX_CANDIDATES)) {
    const found = await get(url, opts, async (res) => {
      const declaredLength = Number(res.headers.get("content-length"));
      if (Number.isFinite(declaredLength) && declaredLength > ICON_MAX_BYTES) {
        await res.body?.cancel();
        return null;
      }
      const bytes = await readUpTo(res, ICON_MAX_BYTES + 1);
      if (!bytes?.length || bytes.length > ICON_MAX_BYTES) return null;
      const type = sniffImage(bytes);
      return type ? { iconUrl: url, bytes, type } : null;
    });
    if (found) return found;
  }
  return null;
}

/**
 * The icon of the site at `origin`: { iconUrl, bytes, type } or null.
 * `signal` cancels (an AbortError is thrown); `allowLocal` is for tests.
 */
export async function findIcon(origin, { signal, allowLocal = false } = {}) {
  const budget = withTimeout(SITE_BUDGET_MS, signal);
  const opts = { signal: budget.signal, allowLocal };
  try {
    for (const o of [origin, ...variants(origin)]) {
      const found = await tryOrigin(o, opts);
      if (found) return found;
    }
    return null;
  } catch (e) {
    // The user's cancel ends the run; the site's own budget only ends the site.
    if (signal?.aborted) throw e;
    return null;
  } finally {
    budget.done();
  }
}
