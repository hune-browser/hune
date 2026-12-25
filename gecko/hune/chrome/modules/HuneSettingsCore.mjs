// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript shared with the settings page; tested by hune/settings_test.ts
//
// The parts of Hune's settings page (hune/chrome/pages/settings.js) that
// need no browser: the backup of tabs and spaces (config pref and the
// bridge NRWorkspaces exports to the page), and the JSON prefs behind the
// small rows (tab sleep memory, idle reclaim, quit on the last tab of a
// space). Prefs are passed in (Services.prefs or a fake), so Deno's unit
// tests import this same file (hune/settings_test.ts).

export const BACKUP_CONFIG_PREF = "hune.workspaces.backup.config";
export const SPACES_CONFIG_PREF = "hune.workspaces.v4.config";
export const UNLOAD_PREF = "hune.tabs.autoUnload";
export const IDLE_RECLAIM_PREF = "hune.memory.idleReclaim";

/** Same values as the workspaces feature (workspaces-backup-helpers.ts). */
export const BACKUP_DEFAULTS = {
  enabled: true,
  intervalMinutes: 15,
  retentionDays: 14,
  maxPreRestoreBackups: 10,
};

function readJson(prefs, name, fallback = {}) {
  try {
    const v = JSON.parse(prefs.getStringPref(name, ""));
    return v && typeof v === "object" && !Array.isArray(v) ? v : fallback;
  } catch (_) {
    return fallback;
  }
}

/** Writes one field of a JSON pref, keeping the others. */
export function writeField(prefs, name, field, value) {
  const all = readJson(prefs, name);
  all[field] = value;
  prefs.setStringPref(name, JSON.stringify(all));
}

// --- restart ----------------------------------------------------------------

// The settings that only apply after a restart, and were changed since this
// run began. The module lives as long as the browser, so the list survives a
// reload of the settings page and starts empty after a restart.
const restartFirst = new Map();
const restartPending = new Set();

/**
 * Notes a change of a setting that needs a restart: `before` is the value it
 * had, `after` the one it has now. Putting it back where it was in this run
 * cancels it. Returns how many settings wait for a restart.
 */
export function noteRestart(key, before, after) {
  if (!restartFirst.has(key)) restartFirst.set(key, before);
  if (restartFirst.get(key) === after) restartPending.delete(key);
  else restartPending.add(key);
  return restartPending.size;
}

/**
 * Reset…: reads every restart setting (`read(row)`, keyed by `row.label`),
 * runs `clear()`, then notes each against the value it had before, so a
 * setting the reset changes counts even if this run never touched it.
 * Returns how many settings wait for a restart.
 */
export function resetAndNoteRestart(rows, read, clear) {
  const before = rows.map((row) => read(row));
  clear();
  rows.forEach((row, i) => noteRestart(row.label, before[i], read(row)));
  return restartPending.size;
}

/** How many noted settings wait for a restart. */
export function restartCount() {
  return restartPending.size;
}

/** Forgets every noted setting (tests). */
export function resetRestart() {
  restartFirst.clear();
  restartPending.clear();
}

// --- backup ---------------------------------------------------------------

export function readBackupConfig(prefs) {
  const raw = readJson(prefs, BACKUP_CONFIG_PREF);
  return {
    ...BACKUP_DEFAULTS,
    ...(typeof raw.enabled === "boolean" ? { enabled: raw.enabled } : {}),
  };
}

/** Automatic backup on or off; the other backup limits are kept. */
export function setAutoBackup(prefs, enabled) {
  const all = { ...BACKUP_DEFAULTS, ...readJson(prefs, BACKUP_CONFIG_PREF) };
  all.enabled = Boolean(enabled);
  prefs.setStringPref(BACKUP_CONFIG_PREF, JSON.stringify(all));
}

const KINDS = ["auto", "manual", "pre-restore"];

/**
 * The backups as the page lists them: newest first, a kind the page knows,
 * counts that are numbers.
 */
export function sortBackups(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((b) => b && typeof b.fileName === "string")
    .map((b) => ({
      fileName: b.fileName,
      kind: KINDS.includes(b.kind) ? b.kind : "auto",
      capturedAt: Number.isFinite(b.capturedAt) ? b.capturedAt : 0,
      tabCount: Number.isFinite(b.tabCount) ? b.tabCount : 0,
      workspaceCount: Number.isFinite(b.workspaceCount) ? b.workspaceCount : 0,
    }))
    .sort((a, b) => b.capturedAt - a.capturedAt);
}

/** The rows the list shows before "Show more" (#411). */
export const BACKUP_ROWS = 5;

/**
 * The first `rows` copies of a sorted list, in local days: newest first,
 * each day with the time of its newest copy.
 */
export function backupDays(list, rows = list.length) {
  const days = [];
  let last = "";
  for (const b of list.slice(0, rows)) {
    const day = new Date(b.capturedAt).toDateString();
    if (day !== last) days.push({ at: b.capturedAt, items: [] });
    last = day;
    days.at(-1).items.push(b);
  }
  return days;
}

/** How many days lie between a copy's day and today's (0 today, -1 yesterday). */
export function dayOffset(at, now) {
  const start = (time) => new Date(time).setHours(0, 0, 0, 0);
  // Rounded: a day that changes clocks is not 24 hours.
  return Math.round((start(at) - start(now)) / 86_400_000);
}

/**
 * The backup calls of the NRWorkspaces actor, which exports them to the page
 * (NRWorkspacesChild.exportBackupBridge). Each call answers { ok: true,
 * data } or { ok: false, error }, never throws.
 */
export function backupApi(bridge) {
  const call = async (name, ...args) => {
    const fn = bridge?.[name];
    if (typeof fn !== "function") return { ok: false, error: "unavailable" };
    try {
      const r = await fn(...args);
      return r?.success
        ? { ok: true, data: r.data }
        : { ok: false, error: r?.error ?? "unknown" };
    } catch (e) {
      // The page only shows "That did not work": keep the cause.
      console.error("[HuneSettings] backup", name, e);
      return { ok: false, error: String(e) };
    }
  };
  return {
    now: () => call("NRWorkspacesBackupNow"),
    async list() {
      const r = await call("NRWorkspacesListBackups");
      return r.ok ? { ok: true, data: sortBackups(r.data) } : r;
    },
    async restore(fileName) {
      const r = await call("NRWorkspacesRestoreBackup", fileName);
      if (!r.ok) return r;
      return r.data?.success === false
        ? { ok: false, error: r.data.error ?? "restore-failed" }
        : { ok: true, data: { skipped: r.data?.skippedCount ?? 0 } };
    },
    async remove(fileName) {
      const r = await call("NRWorkspacesDeleteBackup", fileName);
      return r.ok && !r.data ? { ok: false, error: "delete-failed" } : r;
    },
  };
}

// --- small rows -------------------------------------------------------------

export function readIdleReclaim(prefs) {
  return readJson(prefs, IDLE_RECLAIM_PREF).enabled !== false;
}

export function setIdleReclaim(prefs, enabled) {
  writeField(prefs, IDLE_RECLAIM_PREF, "enabled", Boolean(enabled));
}

export function readExitOnLastTab(prefs) {
  return readJson(prefs, SPACES_CONFIG_PREF).exitOnLastTabClose === true;
}

export function setExitOnLastTab(prefs, on) {
  writeField(prefs, SPACES_CONFIG_PREF, "exitOnLastTabClose", Boolean(on));
}

// --- redesign T4: the ten sections ------------------------------------------

/** The settings sections, in the order of the nav (hune://settings/<id>). */
export const SECTION_IDS = [
  "general",
  "appearance",
  "tabs",
  "search",
  "privacy",
  "passwords",
  "downloads",
  "shortcuts",
  "advanced",
  "about",
];

/**
 * Firefox's preference panes and anchors → a section. The same tables as
 * PREFERENCE_PANES and PREFERENCE_ANCHORS in hune-pages/url.ts
 * (hune/settings_test.ts compares them).
 */
export const PREFERENCE_PANES = {
  general: "general",
  home: "appearance",
  sync: "general",
  search: "search",
  privacy: "privacy",
  containers: "tabs",
  experimental: "advanced",
  morefrommozilla: "about",
};
export const PREFERENCE_ANCHORS = {
  "privacy-logins": "passwords",
  logins: "passwords",
  "general-downloads": "downloads",
  downloads: "downloads",
  filesandapplications: "downloads",
};

/** Section for a hash of Hune's settings or of about:preferences, or "". */
export function sectionFor(ref) {
  const raw = String(ref ?? "").replace(/^#/, "").toLowerCase();
  if (SECTION_IDS.includes(raw)) return raw;
  const name = raw.replace(/^pane/, "");
  if (Object.hasOwn(PREFERENCE_ANCHORS, name)) return PREFERENCE_ANCHORS[name];
  const pane = name.split("-")[0];
  return Object.hasOwn(PREFERENCE_PANES, pane) ? PREFERENCE_PANES[pane] : "";
}

/** Compact mode as one choice: "off", or what it hides ("left", "top", "full"). */
export function readCompact(prefs) {
  if (!prefs.getBoolPref("hune.compact.enabled", false)) return "off";
  const mode = prefs.getStringPref("hune.compact.mode", "full");
  return mode === "left" || mode === "top" ? mode : "full";
}

export function setCompact(prefs, choice) {
  if (choice === "off") {
    prefs.setBoolPref("hune.compact.enabled", false);
    return;
  }
  prefs.setStringPref(
    "hune.compact.mode",
    choice === "left" || choice === "top" ? choice : "full",
  );
  prefs.setBoolPref("hune.compact.enabled", true);
}

/** Tab sleep on or off; the other sleep settings are kept. */
export function readSleepEnabled(prefs) {
  return readJson(prefs, UNLOAD_PREF).enabled !== false;
}

export function setSleepEnabled(prefs, on) {
  writeField(prefs, UNLOAD_PREF, "enabled", Boolean(on));
}

export const SLEEP_MINUTES = [15, 30, 60];

// 2147483647 ms (a signed 32-bit int, about 24.8 days) in whole minutes; same as MAX_INACTIVE_MINUTES in tab-auto-unload/types.ts.
export const MAX_SLEEP_MINUTES = 35791;

export function readSleepMinutes(prefs) {
  const m = readJson(prefs, UNLOAD_PREF).minInactiveMinutes;
  return Number.isFinite(m) && m > 0 ? Math.min(m, MAX_SLEEP_MINUTES) : 30;
}

export function setSleepMinutes(prefs, minutes) {
  const n = Math.round(Number(minutes));
  if (!Number.isFinite(n) || n < 1) return false;
  writeField(
    prefs,
    UNLOAD_PREF,
    "minInactiveMinutes",
    Math.min(n, MAX_SLEEP_MINUTES),
  );
  return true;
}

/**
 * The languages websites are asked for (intl.accept_languages) from what
 * the user typed: codes separated by commas or spaces, each one a valid
 * language tag, no repeat. Returns null when a code is not one.
 */
export function parseLanguages(text) {
  const out = [];
  for (const raw of String(text ?? "").split(/[\s,;]+/).filter(Boolean)) {
    let tag;
    try {
      tag = Intl.getCanonicalLocales(raw)[0];
    } catch (_) {
      return null;
    }
    if (!out.includes(tag)) out.push(tag);
  }
  return out.length ? out : null;
}

/** The three address-bar sources the "open tabs, history, bookmarks" row sets. */
export const URLBAR_SOURCES = [
  "browser.urlbar.suggest.openpage",
  "browser.urlbar.suggest.history",
  "browser.urlbar.suggest.bookmark",
];

/** Proxy kinds of the settings: Firefox's network.proxy.type values. */
export const PROXY = { none: 0, manual: 1, system: 5 };

export function readProxy(prefs) {
  const type = prefs.getIntPref("network.proxy.type", PROXY.system);
  return type === PROXY.none
    ? "none"
    : type === PROXY.manual
    ? "manual"
    : "system";
}

/**
 * Manual proxy: one address and port for every kind of connection. A
 * port outside 1-65535, or a host with a space, is refused (false).
 */
export function setManualProxy(prefs, host, port) {
  const h = String(host ?? "").trim();
  const p = Math.round(Number(port));
  if (!h || /\s/.test(h) || !Number.isInteger(p) || p < 1 || p > 65535) {
    return false;
  }
  prefs.setStringPref("network.proxy.http", h);
  prefs.setIntPref("network.proxy.http_port", p);
  prefs.setBoolPref("network.proxy.share_proxy_settings", true);
  prefs.setStringPref("network.proxy.ssl", h);
  prefs.setIntPref("network.proxy.ssl_port", p);
  return true;
}

/** Prefs the reset leaves alone: the spaces themselves and their config. */
export const KEEP_ON_RESET = [
  SPACES_CONFIG_PREF,
  BACKUP_CONFIG_PREF,
  "hune.workspaces.v4.store",
];

/** The prefs a reset puts back to their defaults: the page's, minus the kept. */
export function prefsToReset(listed) {
  return [...new Set(listed)].filter((p) => p && !KEEP_ON_RESET.includes(p))
    .sort();
}

/** Whether an error of the change means "that is not the current password". */
export function wrongPrimaryPassword({ badPassword, abort }) {
  return (e, moved) => e?.result === badPassword || (!moved && e?.result === abort);
}

/** A key left on the new password by a failed change: put back first. */
let stuck = null;

/**
 * Sets (old ""), changes, or removes (next "") the primary password, in the
 * order of Firefox's own dialog (changemp.js): the lockstore's key first
 * when there is one, put back if Gecko's token then refuses. When it cannot
 * be put back, the next try starts with that. `kek` is ProfileKekPassword,
 * `isWrong` is wrongPrimaryPassword().
 * Returns "ok", "wrong" (the current password) or "failed": try again.
 */
export async function changePrimaryPassword({ token, kek, isWrong }, old, next) {
  if (stuck) {
    try {
      await kek.update(stuck.next, stuck.old);
      stuck = null;
    } catch (e) {
      console.error("[HuneSettings] primary password: key not put back", e?.name);
      return "failed";
    }
  }
  let moved = false;
  try {
    if (!token.hasPassword || await kek.exists()) {
      await kek.update(old, next);
      moved = true;
    }
    await token.changePassword(old, next);
    return "ok";
  } catch (e) {
    if (moved) {
      try {
        await kek.update(next, old);
      } catch (back) {
        console.error("[HuneSettings] primary password: key not put back", back?.name);
        stuck = { old, next };
        return "failed";
      }
    }
    return isWrong(e, moved) ? "wrong" : "failed";
  }
}
