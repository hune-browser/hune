// SPDX-License-Identifier: MPL-2.0
//
// The sites listed by the address bar before anything is typed (and by
// Firefox's top sites) read their icon for one address and its http/https
// twin only. A site's icon is often stored under the other host form
// (www.youtube.com when the listed address is youtube.com, after a redirect
// or an import), and the list then showed a globe (#408). This also reads
// the www and bare forms, from Places alone: nothing is fetched.

/** The other addresses of the same site: http or https, with or without www. */
/** @param {string} url */
export function siteForms(url) {
  const u = new URL(url);
  if (u.protocol !== "http:" && u.protocol !== "https:") return [];
  const bare = u.hostname.replace(/^www\./, "");
  /** @type {string[]} */
  const out = [];
  for (const protocol of ["https:", "http:"]) {
    for (const host of [bare, "www." + bare]) {
      const form = new URL(u.href);
      form.protocol = protocol;
      form.hostname = host;
      if (form.href !== u.href) out.push(form.href);
    }
  }
  return out;
}

/**
 * Makes `provider` (Firefox's, by default) try them when a page has no icon.
 * @param {any} [provider]
 */
export function init(
  provider = ChromeUtils.importESModule(
    "resource://gre/modules/NewTabUtils.sys.mjs",
  ).NewTabUtils.activityStreamProvider,
) {
  if (provider.huneSiteForms) return;
  provider.huneSiteForms = true;
  const load = provider._loadIcons;
  provider._loadIcons = async function (
    /** @type {{ spec: string }} */ uri,
    /** @type {number} */ width,
  ) {
    const own = await load.call(this, uri, width);
    if (own) return own;
    for (const form of siteForms(uri.spec)) {
      const found = await load.call(this, Services.io.newURI(form), width);
      if (found) return found;
    }
    return null;
  };
}
