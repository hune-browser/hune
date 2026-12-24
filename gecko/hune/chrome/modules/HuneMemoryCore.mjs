// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript shared with the memory page; tested by hune/memory_test.ts
//
// The parts of Hune's memory page (hune/chrome/pages/memory.js) that need no
// browser: reading the spaces (read only, from the prefs the workspaces and
// hune-spaces features write), sharing a process's memory between its tabs,
// and building what the page draws, tabs grouped by space.

export const SPACES_STORE_PREF = "hune.workspaces.v4.store";
export const SPACES_LOOKS_PREF = "hune.spaces.looks";

/** The colour keys of hune-spaces/looks.ts, as the space bar paints them. */
export const SPACE_COLORS = {
  dusk: "#E0763A",
  rose: "#D2697D",
  ochre: "#C8962C",
  sage: "#6F9A6B",
  teal: "#2F9A92",
  sky: "#4C8CC4",
  violet: "#8C7BD6",
  ink: "#7A6A58",
};

function readJson(text) {
  try {
    const v = JSON.parse(text || "{}");
    return v && typeof v === "object" ? v : {};
  } catch (_) {
    return {};
  }
}

/** The spaces in their order: [{ id, name, color }]; none if there are none. */
export function readSpaces(prefs) {
  const store = readJson(prefs.getStringPref(SPACES_STORE_PREF, "{}"));
  const looks = readJson(prefs.getStringPref(SPACES_LOOKS_PREF, "{}"));
  const data = new Map(Array.isArray(store.data) ? store.data : []);
  const order = Array.isArray(store.order) ? store.order : [];
  const spaces = [];
  for (const id of order) {
    const space = data.get(id);
    if (!space || typeof space.name !== "string") continue;
    const key = looks[id]?.color;
    spaces.push({
      id,
      name: space.name,
      color: Object.hasOwn(SPACE_COLORS, key) ? SPACE_COLORS[key] : null,
    });
  }
  return {
    spaces,
    defaultId: typeof store.defaultID === "string" ? store.defaultID : "",
  };
}

/**
 * The memory of each tab: its process's memory divided by the tabs that
 * process holds (one process per site). tabs: [{ pid }] (pid null for a
 * sleeping or built-in tab); procs: Map pid -> bytes.
 */
export function shareMemory(tabs, procs) {
  const held = new Map();
  for (const t of tabs) {
    if (t.pid != null && procs.has(t.pid)) {
      held.set(t.pid, (held.get(t.pid) ?? 0) + 1);
    }
  }
  return tabs.map((t) =>
    t.pid != null && procs.has(t.pid) ? procs.get(t.pid) / held.get(t.pid) : 0
  );
}

/**
 * The processes that are one part of Hune each, apart from the tabs':
 * procs: [{ pid, type, memory }] as ChromeUtils.requestProcInfo names them,
 * the parent typed "browser". tabProcs (pid -> bytes) holds the processes a
 * tab's memory can be shared from.
 */
export function splitProcesses(procs) {
  const parts = { interface: 0, graphics: 0, extensions: 0 };
  const tabProcs = new Map();
  for (const p of procs) {
    if (p.type === "browser") parts.interface += p.memory;
    else if (p.type === "gpu") parts.graphics += p.memory;
    else if (p.type === "extension") parts.extensions += p.memory;
    else tabProcs.set(p.pid, p.memory);
  }
  return { parts, tabProcs };
}

/**
 * Sorts the engine's memory reports by extension, one report at a time so
 * that none is kept. A report belongs to an extension when its path names
 * the extension's moz-extension host: "own" in the extensions' process,
 * "pages" in a page's process (its content scripts). Memory no path names
 * cannot be told apart, so both figures are floors. extensions: [{ id, host }].
 */
export function extensionAttributor(extensions) {
  const found = new Map(extensions.map((e) => [e.id, { own: 0, pages: 0 }]));
  // Reports write "/" as a backslash inside a URL.
  const marks = extensions.map((e) => [e.id, "moz-extension:\\\\" + e.host]);
  return {
    add(process, path, units, amount) {
      // Bytes of the "explicit" tree only: the other trees count them again.
      if (units !== 0 || !path.startsWith("explicit/")) return;
      const mark = marks.find(([, text]) => path.includes(text));
      if (!mark) return;
      const figure = found.get(mark[0]);
      if (process.startsWith("extension")) figure.own += amount;
      else if (process.startsWith("web")) figure.pages += amount;
    },
    result: () => found,
  };
}

/**
 * What the page draws. tabs: [{ spaceId, asleep, memory, ...}]; total: all
 * Hune processes, in bytes. A tab with no known space belongs to the
 * default one (or the first); with no space at all there is one nameless
 * group. Awake tabs come first, the heaviest first. parts: what
 * splitProcesses counted; with the groups and "other" they add up to total.
 */
export function buildReport(
  { total, tabs, spaces, defaultId, parts = {} },
) {
  const groups = spaces.length
    ? spaces.map((s) => ({ ...s, tabs: [] }))
    : [{ id: "", name: "", color: null, tabs: [] }];
  const byId = new Map(groups.map((g) => [g.id, g]));
  const fallback = byId.get(defaultId) ?? groups[0];
  for (const tab of tabs) (byId.get(tab.spaceId) ?? fallback).tabs.push(tab);
  for (const g of groups) {
    g.tabs.sort((a, b) => (a.asleep - b.asleep) || (b.memory - a.memory));
    g.memory = g.tabs.reduce((n, t) => n + t.memory, 0);
    g.awake = g.tabs.filter((t) => !t.asleep).length;
  }
  const tabsMemory = groups.reduce((n, g) => n + g.memory, 0);
  const { interface: ui = 0, graphics = 0, extensions = 0 } = parts;
  return {
    total,
    groups,
    tabCount: tabs.length,
    interface: ui,
    graphics,
    extensions,
    // Every other process, and a page's processes no tab is shown in.
    other: Math.max(0, total - tabsMemory - ui - graphics - extensions),
  };
}

/**
 * Why a tab never sleeps, for the Memory page's row: a pinned tab never does
 * (whatever its site), otherwise a site of the "never sleep" list (the exact
 * host or a parent) or the exclusion mark Hune puts on such a tab.
 * A tab or folder marked "Never sleep" in the menus (`never`) is kept by its
 * mark, not by its site: "marked", with no site list to take it out of.
 * Returns "pinned", "marked", "listed" or null.
 */
export function awakeReason({ pinned, host, list, marked, never = false }) {
  if (pinned) return "pinned";
  if (never) return "marked";
  const hostListed = !!host &&
    list.some((p) => host === p || host.endsWith(`.${p}`));
  return hostListed || marked ? "listed" : null;
}
