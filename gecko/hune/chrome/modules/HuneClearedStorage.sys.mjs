// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko (Services, ChromeUtils)
//
// Clearing a site's data also clears what its sleeping tabs keep for it.
// Gecko clears the sessionStorage of the pages that are loaded; a tab asleep
// has its copy in the session, and gave it back when it woke up (#174).
// Closed tabs are out of reach here: "Forget this site" drops them, "Clear
// cookies and site data" leaves them as Firefox does.

const TOPIC = "browser:purge-sessionStorage";

/** The site of a stored origin ("https://a.example:8080^userContextId=2"). */
function hostOf(origin) {
  try {
    return new URL(origin.split("^")[0]).hostname;
  } catch (_) {
    return "";
  }
}

/**
 * What stays of a tab's stored pages ({ origin: values }) once the ones
 * `cleared(host)` names are gone; the same object when nothing goes, null
 * when nothing stays.
 */
export function storageLeft(storage, cleared) {
  const entries = Object.entries(storage ?? {});
  const left = entries.filter(([origin]) => !cleared(hostOf(origin)));
  if (left.length === entries.length) return storage;
  return left.length ? Object.fromEntries(left) : null;
}

/** The notice of ClearDataService: a site and its containers, a host, or everything. */
function readNotice(subject, host) {
  if (subject) {
    const { schemelessSite, patternJSON } = subject.QueryInterface(Ci.nsIClearBySiteEntry);
    return { site: schemelessSite, userContextId: JSON.parse(patternJSON || "{}").userContextId };
  }
  return { site: host || null };
}

function onPurge(subject, _topic, data) {
  const { site, userContextId } = readNotice(subject, data);
  const { TabStateCache } = ChromeUtils.importESModule(
    "moz-src:///browser/components/sessionstore/TabStateCache.sys.mjs",
  );
  const cleared = (host) => !site || (host && Services.eTLD.hasRootDomain(host, site));
  let changed = false;
  for (const win of Services.wm.getEnumerator("navigator:browser")) {
    for (const tab of win.gBrowser?.tabs ?? []) {
      if (userContextId !== undefined && tab.userContextId !== userContextId) continue;
      const key = tab.linkedBrowser.permanentKey;
      const storage = TabStateCache.get(key)?.storage;
      const left = storageLeft(storage, cleared);
      if (left === storage) continue;
      TabStateCache.update(key, { storage: left });
      changed = true;
    }
  }
  if (!changed) return;
  // The session file still has it: written again now, not within a minute.
  const { SessionSaver } = ChromeUtils.importESModule(
    "moz-src:///browser/components/sessionstore/SessionSaver.sys.mjs",
  );
  SessionSaver.run();
}

export const HuneClearedStorage = {
  startup() {
    Services.obs.addObserver((subject, topic, data) => {
      try {
        onPurge(subject, topic, data);
      } catch (e) {
        console.error("[HuneClearedStorage]", e);
      }
    }, TOPIC);
  },
};
