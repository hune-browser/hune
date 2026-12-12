// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck
//
// Finds the icon of a site, for the two "Fetch icons" offers (the import
// step, HuneImportIcons.sys.mjs, and the bookmarks and history pages,
// HuneFavicons.sys.mjs). An import first copies the icons the source browser
// already holds (HuneImportCore sourceIcons); this asks the network only for
// what is still missing.
//
// Per site, in order: the home page's <link rel="icon"> tags, then
// /favicon.ico, then /apple-touch-icon.png; and, when none of that works, the
// other forms of the host (HuneImportCore iconOrigins: https then http, the
// www form of a two-label host). What a bookmark may make the browser do
// stays limited: only public web hosts (never this machine, a private or
// link-local address or a `.local` name, checked by name and then by the
// addresses the name resolves to), no cookie and no referrer, three
// seconds per request and seven per site, every answer read through a byte
// limit and accepted only when its bytes are an image.
//
// Redirects are followed (http to https, apex to www, an icon moved to a
// CDN are common), each hop checked as the first request is: a hop to
// anything but a public web host is refused before it is sent, and at most
// MAX_REDIRECTS hops. The requests a user starts are exempt from HTTPS-Only:
// they carry no cookie, and a site that answers over http only would
// otherwise never get an icon. The background pass (`httpsOnly`) asks the
// https forms only, follows https redirects only and is not exempt.

import {
  hostAllowed,
  ICON_MAX_BYTES,
  iconCandidates,
  iconOrigins,
  iconOutcome,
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
const MAX_REDIRECTS = 5;

// By name, then by the addresses the name resolves to (HuneImportCore
// hostAllowed): a public name pointing into the user's network is refused.
async function allowed(uri, allowLocal) {
  let host = "";
  try {
    host = uri.host;
  } catch (_) { /* no host: file:, data: */ }
  try {
    return await hostAllowed(uri.scheme, host, allowLocal);
  } catch (_) {
    return false;
  }
}

/**
 * One GET through a channel: { status, type, bytes, truncated } or null.
 * At most `max` bytes are read; past that the request is cancelled and
 * `truncated` is set.
 */
function load(url, { signal, allowLocal, httpsOnly }, max) {
  const { NetUtil } = ChromeUtils.importESModule(
    "resource://gre/modules/NetUtil.sys.mjs",
  );
  return new Promise((resolve) => {
    let channel;
    try {
      channel = NetUtil.newChannel({
        uri: url,
        loadUsingSystemPrincipal: true,
        contentPolicyType: Ci.nsIContentPolicy.TYPE_OTHER,
      });
    } catch (_) {
      resolve(null);
      return;
    }
    channel.loadFlags |= Ci.nsIRequest.LOAD_ANONYMOUS |
      Ci.nsIRequest.LOAD_BACKGROUND;
    if (!httpsOnly) {
      channel.loadInfo.httpsOnlyStatus |= Ci.nsILoadInfo.HTTPS_ONLY_EXEMPT;
    }
    // A system load sends no referrer.
    if (channel instanceof Ci.nsIHttpChannel) {
      channel.redirectionLimit = MAX_REDIRECTS;
    }
    channel.notificationCallbacks = {
      QueryInterface: ChromeUtils.generateQI([
        "nsIInterfaceRequestor",
        "nsIChannelEventSink",
      ]),
      getInterface(iid) {
        return this.QueryInterface(iid);
      },
      asyncOnChannelRedirect(_old, next, _flags, callback) {
        allowed(next.URI, allowLocal).then((allow) => {
          const ok = allow && (!httpsOnly || next.URI.scheme === "https");
          if (ok) {
            next.loadFlags |= Ci.nsIRequest.LOAD_ANONYMOUS;
            if (!httpsOnly) {
              next.loadInfo.httpsOnlyStatus |= Ci.nsILoadInfo.HTTPS_ONLY_EXEMPT;
            }
          }
          callback.onRedirectVerifyCallback(
            ok ? Cr.NS_OK : Cr.NS_ERROR_ABORT,
          );
        });
      },
    };
    const chunks = [];
    let size = 0;
    let truncated = false;
    let settled = false;
    const onAbort = () => {
      try {
        channel.cancel(Cr.NS_BINDING_ABORTED);
      } catch (_) { /* already over */ }
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    if (signal?.aborted) onAbort();
    const finish = (value) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener("abort", onAbort);
      resolve(value);
    };
    try {
      channel.asyncOpen({
        QueryInterface: ChromeUtils.generateQI([
          "nsIStreamListener",
          "nsIRequestObserver",
        ]),
        onStartRequest() {},
        onDataAvailable(_req, stream, _offset, count) {
          const input = Cc["@mozilla.org/binaryinputstream;1"].createInstance(
            Ci.nsIBinaryInputStream,
          );
          input.setInputStream(stream);
          const bytes = input.readByteArray(count);
          if (truncated) return;
          const room = max - size;
          chunks.push(Uint8Array.from(bytes.slice(0, room)));
          size += Math.min(count, room);
          if (count > room) {
            truncated = true;
            onAbort();
          }
        },
        onStopRequest(req, status) {
          if (!Components.isSuccessCode(status) && !truncated) {
            finish(null);
            return;
          }
          let code = 0;
          let type = "";
          try {
            const http = req.QueryInterface(Ci.nsIHttpChannel);
            code = http.responseStatus;
            type = http.getResponseHeader("content-type");
          } catch (_) { /* no status or no type */ }
          const out = new Uint8Array(size);
          let at = 0;
          for (const c of chunks) {
            out.set(c, at);
            at += c.length;
          }
          finish({ status: code, type, bytes: out, truncated });
        },
      });
    } catch (_) {
      finish(null);
    }
  });
}

// `trace` records what the site's requests met, for iconOutcome: a request
// that got an HTTP answer (any status), one cut by its timeout.
async function get(url, { signal, allowLocal, httpsOnly, trace }, max) {
  let uri;
  try {
    uri = Services.io.newURI(url);
  } catch (_) {
    return null;
  }
  const limit = withTimeout(TIMEOUT_MS, signal);
  try {
    // The lookup counts in the request's time: a name that never resolves
    // is a timeout, not a site with no icon.
    const ok = await new Promise((resolve) => {
      const stop = () => resolve(false);
      limit.signal.addEventListener("abort", stop, { once: true });
      if (limit.signal.aborted) stop();
      allowed(uri, allowLocal).then((v) => {
        limit.signal.removeEventListener("abort", stop);
        resolve(v);
      });
    });
    if (signal?.aborted) throw new DOMException("aborted", "AbortError");
    if (!ok) {
      if (limit.signal.aborted) trace.timedOut = true;
      return null;
    }
    const res = await load(
      url,
      { signal: limit.signal, allowLocal, httpsOnly },
      max,
    );
    if (signal?.aborted) throw new DOMException("aborted", "AbortError");
    if (res?.status) trace.answered = true;
    else if (limit.signal.aborted) trace.timedOut = true;
    if (!res || res.status < 200 || res.status > 299) return null;
    return res;
  } finally {
    limit.done();
  }
}

async function declaredIcons(origin, opts) {
  const home = `${origin}/`;
  const res = await get(home, opts, PAGE_MAX_BYTES);
  if (!res || !/html/i.test(res.type)) return [];
  return parseIconLinks(new TextDecoder().decode(res.bytes), home);
}

async function tryOrigin(origin, opts) {
  const declared = await declaredIcons(origin, opts);
  for (const url of iconCandidates(origin, declared, MAX_CANDIDATES)) {
    const res = await get(url, opts, ICON_MAX_BYTES + 1);
    if (!res?.bytes.length || res.truncated) continue;
    const type = sniffImage(res.bytes);
    if (type) return { iconUrl: url, bytes: res.bytes, type };
  }
  return null;
}

/**
 * The icon of the site at `origin` and why there is none:
 * { icon: { iconUrl, bytes, type } | null, outcome }, outcome "found" or
 * one of HuneImportCore ICON_FAILURES (iconOutcome). `signal` cancels (an
 * AbortError is thrown); `allowLocal` is for tests; `httpsOnly` (the
 * background pass) asks the https forms of the site only.
 */
export async function lookUpIcon(
  origin,
  { signal, allowLocal = false, httpsOnly = false } = {},
) {
  const budget = withTimeout(SITE_BUDGET_MS, signal);
  const trace = { answered: false, timedOut: false };
  const opts = { signal: budget.signal, allowLocal, httpsOnly, trace };
  const forms = iconOrigins(origin).filter((o) =>
    !httpsOnly || o.startsWith("https:")
  );
  try {
    for (const o of forms) {
      const found = await tryOrigin(o, opts);
      if (found) return { icon: found, outcome: "found" };
    }
  } catch (e) {
    // The user's cancel ends the run; the site's own budget only ends the site.
    if (signal?.aborted) throw e;
    // Anything but the budget is a fault here, never "no icon".
    if (!budget.signal.aborted) return { icon: null, outcome: "error" };
    trace.timedOut = true;
  } finally {
    budget.done();
  }
  return { icon: null, outcome: iconOutcome(trace) };
}

/** The icon of the site at `origin`: { iconUrl, bytes, type } or null. */
export async function findIcon(origin, options) {
  return (await lookUpIcon(origin, options)).icon;
}
