// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko (Services, ChromeUtils); the logic is tested by hune/firstrun_test.ts
//
// The first launch window (design/refonte/PLAN.md, T8): Hune's welcome
// (hune/chrome/pages/welcome.html) in a window of its own, 1080 x 700,
// with Windows' own minimise and close buttons and no maximise, before the
// first browser window.
//
// How it comes first without C++: a command-line handler that runs before
// the browser's own ("a-" sorts before "m-browser") opens the window as a
// modal window with no parent. Gecko spins the event loop until it closes,
// as Firefox did for years with its import wizard at first start; only
// then does the browser's handler open the browser window, with the theme,
// language and search engine already chosen. Imported tabs and the first
// spaces need a browser window: they wait here until it has started.
//
// Not opened under automation (Marionette) or headless, where nothing can
// close it, unless hune.firstrun.window says "always" (the QA run does).
//
// Firefox's early blank window (BrowserGlue, "app-startup", before any
// command-line handler) opens once the profile has a saved window size,
// which hune-theme/early.ts seeds on a new profile (RC6, C4). It stood
// behind the tour, black, until the browser window took it over (RC11,
// A1): at a start that shows the tour it is held back for this session.

import {
  ALLOW_LOCAL_ICONS_PREF,
  dataUrlOf,
  hostAllowed,
  iconRequestAllowed,
  mergeArcSeen,
  readBounded,
  withTimeout,
} from "./HuneImportCore.mjs";

export const DONE_PREF = "hune.onboarding.done";
export const SHOWN_PREF = "hune.onboarding.shown";
/** "auto" (default), "always" (tests) or "never". */
export const WINDOW_PREF = "hune.firstrun.window";
/** Tests only: closes the window that many milliseconds after it loads. */
export const TEST_CLOSE_PREF = "hune.firstrun.testCloseMs";
/** Tests only: where to save a picture of the window before that. */
export const TEST_SHOT_PREF = "hune.firstrun.testShot";
export const WINDOW_URL = "chrome://hune-pages/content/welcome.html";
/** Firefox's early blank window at startup (BrowserGlue). */
export const BLANK_WINDOW_PREF = "browser.startup.blankWindow";
export const WIDTH = 1080;
export const HEIGHT = 700;
/** Native minimise and close; a dialog has no maximise and keeps its size. */
export const FEATURES =
  `chrome,dialog,centerscreen,titlebar,minimizable,close,width=${WIDTH},height=${HEIGHT}`;
/** Event the hune-spaces feature listens to in the browser window. */
export const SPACES_EVENT = "hune-spaces-setup";
export const MAX_TABS = 300;
const HANDLER_ENTRY = "a-hune-firstrun";
const HANDLER_CONTRACT = "@hune/first-run-command-line-handler;1";
const TAG = "[HuneFirstRun]";

/**
 * Whether the first launch window opens before the browser window: on the
 * first launch of a profile that has neither finished nor been shown the
 * welcome, and not under automation or headless unless asked.
 */
export function shouldOpen(
  { done, shown, mode, initialLaunch, automation, headless },
) {
  if (mode === "never" || !initialLaunch || done || shown) return false;
  if (mode === "always") return true;
  return !automation && !headless;
}

/**
 * Keeps Firefox's early blank window from opening at a start that shows the
 * tour (RC11, A1): false on the default branch, which is not saved, so later
 * starts keep it. `defaults` is the default pref branch. Returns whether it
 * held it back.
 */
export function holdBlankWindow(defaults, willOpen) {
  if (!willOpen) return false;
  defaults.setBoolPref(BLANK_WINDOW_PREF, false);
  return true;
}

/**
 * What a command line that arrives while the tour is open does (RC10, A1).
 * A second launch of Hune (the installer's "launch Hune", a link, the Start
 * menu) is handed to this running instance and handled inside the tour's
 * nested event loop: the browser's handler would open a browser window
 * beside the tour. "defer" holds it until the tour has closed.
 */
export function remoteAction({ tourOpen, initialLaunch }) {
  return tourOpen && !initialLaunch ? "defer" : "pass";
}

/**
 * The web addresses a deferred command line asked to open: `-url x` and the
 * bare arguments that are web pages; anything else is dropped (nothing but
 * pages may open from a command line while the tour runs).
 */
export function urlsFromArgs(args, max = 20) {
  const urls = [];
  for (let i = 0; i < args.length && urls.length < max; i++) {
    let a = args[i];
    if (/^-{1,2}url$/i.test(a)) a = args[++i] ?? "";
    if (/^https?:\/\/\S+$/i.test(a)) urls.push(a);
  }
  return urls;
}

const asList = (v) => (Array.isArray(v) ? v : []);

/**
 * The folder name of a tab group id in a session: Firefox's tab groups
 * (`groups`: id, name) and Zen's folders (`folders`: id, name, parentId;
 * Zen also lists them in `groups`). One level of folders (decision on
 * #169): a folder inside a folder resolves to its top-level folder. Zen's
 * split views are groups too (`splitView`), not folders: "".
 */
function folderOf(groups, folders) {
  const names = new Map();
  const parents = new Map();
  const split = new Set();
  for (const g of groups) {
    if (g?.id == null) continue;
    if (g.splitView) split.add(String(g.id));
    else names.set(String(g.id), String(g.name ?? "").trim());
  }
  for (const f of folders) {
    if (f?.id == null) continue;
    names.set(String(f.id), String(f.name ?? "").trim());
    if (f.parentId != null) parents.set(String(f.id), String(f.parentId));
  }
  return (groupId) => {
    if (groupId == null) return "";
    let id = String(groupId);
    if (split.has(id) || !names.has(id)) return "";
    const seen = new Set([id]);
    while (parents.has(id) && names.has(parents.get(id)) && !seen.has(parents.get(id))) {
      id = parents.get(id);
      seen.add(id);
    }
    return (names.get(id) || names.get(String(groupId)) || "").slice(0, 80);
  };
}

/**
 * The tabs a Firefox-family session held, at most `max`, web pages only:
 * every non-private window's tabs, and the top-level `tabs` of Zen's own
 * zen-sessions.jsonlz4. Each tab: { url, title, pinned, folder, space,
 * essential }. `folder` is its tab group or Zen folder (top level only,
 * see folderOf), `space` the name of its Zen space ("" if none). A tab in
 * a folder is not pinned (Hune's folders are tab groups, which pinned tabs
 * cannot join). Zen's essentials come in pinned; its glance (peek) tabs
 * are left out.
 */
export function tabsFromSession(state, max = MAX_TABS) {
  const tabs = [];
  const windows = asList(state?.windows).filter((w) => !w?.isPrivate);
  const spaceNames = new Map();
  for (const s of [...asList(state?.spaces), ...windows.flatMap((w) => asList(w?.spaces))]) {
    if (s?.uuid != null && typeof s.name === "string" && !spaceNames.has(String(s.uuid))) {
      spaceNames.set(String(s.uuid), s.name.trim().slice(0, 40));
    }
  }
  const lists = [
    ...windows.map((w) => ({ tabs: w.tabs, groups: w.groups, folders: w.folders })),
    { tabs: state?.tabs, groups: state?.groups, folders: state?.folders },
  ];
  for (const list of lists) {
    const folder = folderOf(asList(list.groups), asList(list.folders));
    for (const tab of asList(list.tabs)) {
      if (!tab || tab.zenIsGlance) continue;
      const entries = asList(tab.entries);
      const entry = entries[(tab.index ?? entries.length) - 1];
      if (!entry?.url || !/^(https?|ftp|file):/i.test(entry.url)) continue;
      const inFolder = folder(tab.groupId);
      tabs.push({
        url: entry.url,
        title: entry.title || entry.url,
        pinned: !inFolder && !!(tab.pinned || tab.zenEssential),
        folder: inFolder,
        space: tab.zenWorkspace != null ? spaceNames.get(String(tab.zenWorkspace)) ?? "" : "",
        essential: !!tab.zenEssential,
      });
      if (tabs.length >= max) return tabs;
    }
  }
  return tabs;
}

/**
 * The tabs of a Firefox-family profile from its session files, at most
 * `max`. `firefox` holds the states of recovery.jsonlz4, sessionstore.jsonlz4
 * and previous.jsonlz4 (missing ones left out): snapshots of the same
 * session at different times, so only the newest one counts (by its
 * `session.lastUpdate`, the first given on a tie), lest closed tabs come
 * back. `zen` is zen-sessions.jsonlz4, where Zen also keeps its tabs (pinned
 * and essentials among them): merged in, without the addresses the first
 * already has.
 *
 * @param {{ firefox?: any[], zen?: any }} files
 * @param {number} [max]
 */
export function tabsFromSessions(
  { firefox = [], zen = null } = {},
  max = MAX_TABS,
) {
  let newest = null;
  for (const s of firefox) {
    if (!Array.isArray(s?.windows)) continue;
    if (
      !newest ||
      (s.session?.lastUpdate ?? 0) > (newest.session?.lastUpdate ?? 0)
    ) newest = s;
  }
  const out = tabsFromSession(newest, max);
  const byUrl = new Map(out.map((t) => [t.url, t]));
  for (const tab of tabsFromSession(zen, max)) {
    const known = byUrl.get(tab.url);
    if (known) {
      known.pinned ||= tab.pinned;
      known.folder ||= tab.folder;
      known.space ||= tab.space;
      known.essential ||= tab.essential;
      if (known.folder) known.pinned = false;
      continue;
    }
    if (out.length >= max) break;
    out.push(tab);
  }
  return out;
}

/**
 * Zen's spaces and their tabs, for the "Spaces and pinned tabs" row:
 * { spaces: [{ name }], tabs: [{ url, title, space, pinned, folder }] }.
 * A space with its own cookies in Zen also has `container`, its container there.
 * The spaces come from zen-sessions.jsonlz4 (`spaces`: uuid, name,
 * position), else from the newest session file's windows, else, for a Zen
 * older than its session file, from `places` (its places.sqlite table
 * zen_workspaces: uuid, name, position), in Zen's order.
 * Hune shows six spaces: the tabs of a seventh and later space go into a
 * folder named after it, in the first space, so nothing is lost. Essentials
 * and tabs without a space go to the first space, pinned as they were.
 * No spaces found: { spaces: [], tabs: [] } (the open tabs row still works).
 *
 * @param {{ firefox?: any[], zen?: any, places?: any[] }} files
 * @param {number} [max]
 */
export function spacesFromSessions(
  { firefox = [], zen = null, places = [] } = {},
  max = MAX_TABS,
) {
  let newest = null;
  for (const s of firefox) {
    if (!Array.isArray(s?.windows)) continue;
    if (!newest || (s.session?.lastUpdate ?? 0) > (newest.session?.lastUpdate ?? 0)) newest = s;
  }
  const fromSessions = asList(zen?.spaces).length
    ? asList(zen.spaces)
    : asList(newest?.spaces).length
    ? asList(newest.spaces)
    : asList(newest?.windows).flatMap((w) => asList(w?.spaces));
  const raw = fromSessions.length ? fromSessions : asList(places);
  // The tabs name their space by its uuid (`zenWorkspace`): the old table's
  // spaces are given to the session so its tabs find their names.
  if (!fromSessions.length && newest && raw.length) {
    newest = { ...newest, spaces: raw };
    firefox = [newest];
  }
  const ordered = raw
    .map((s, i) => ({ s, i, at: Number.isFinite(s?.position) ? s.position : i }))
    .sort((a, b) => a.at - b.at || a.i - b.i);
  const names = [];
  const containers = new Map();
  for (const { s } of ordered) {
    const name = typeof s?.name === "string" ? s.name.trim().slice(0, 40) : "";
    if (!name || names.includes(name)) continue;
    names.push(name);
    if (Number.isInteger(s.containerTabId) && s.containerTabId > 0) containers.set(name, s.containerTabId);
  }
  if (!names.length) return { spaces: [], tabs: [] };
  const kept = names.slice(0, MAX_SPACES);
  const tabs = tabsFromSessions({ firefox, zen }, max).map((t) => {
    let { space, folder, pinned } = t;
    if (space && !kept.includes(space)) {
      folder = space;
      pinned = false;
      space = kept[0];
    } else if (t.essential || !space) {
      space = kept[0];
    }
    return { url: t.url, title: t.title, space, pinned, folder };
  });
  const spaces = kept.map((name) => containers.has(name) ? { name, container: containers.get(name) } : { name });
  return { spaces, tabs };
}

/**
 * The names of the first spaces from the welcome's cards, in order, trimmed,
 * without blanks or repeats, at most MAX_SPACES.
 */
export function spaceNames(cards) {
  const out = [];
  for (const c of cards) {
    const name = String(c.name ?? "").trim().slice(0, 40);
    if (!c.on || !name || out.includes(name)) continue;
    out.push(name);
  }
  return out.slice(0, MAX_SPACES);
}

/** The first space and five more (CA-14: up to six). */
export const MAX_SPACES = 6;
/** The attribute that tells which space a tab is in (workspaces feature). */
export const WORKSPACE_TAB_ATTRIBUTE = "floorpWorkspaceId";
export const WORKSPACES_PREF = "hune.workspaces.v4.store";
export const LOOKS_PREF = "hune.spaces.looks";

/**
 * Two space lists merged in order: the first list wins, names trimmed and
 * unique, at most MAX_SPACES. The caller puts first the list that must win
 * (the user's own tour spaces over imported ones). A space with its own
 * cookies (`jar`, see setupSpaces) is never taken for another of its name:
 * it gets a free one ("Work 2") and keeps the first in `was`.
 */
export function mergeSpaceSpecs(first, second) {
  const out = [];
  const seen = new Set();
  for (const list of [first, second]) {
    for (const value of list ?? []) {
      const spec = typeof value === "string" ? { name: value } : value;
      if (!spec || typeof spec !== "object") continue;
      const name = String(spec.name ?? "").trim().slice(0, 40);
      if (!name || out.length >= MAX_SPACES) continue;
      if (spec.jar) {
        const was = spec.was ?? name;
        if (out.some((s) => s.jar === spec.jar && (s.was ?? s.name) === was)) continue;
        const free = freeName(was, seen);
        seen.add(free);
        out.push(free === was ? { ...spec, name: was } : { ...spec, name: free, was });
        continue;
      }
      if (seen.has(name)) continue;
      seen.add(name);
      out.push({ ...spec, name });
    }
  }
  return out;
}

/** `name`, or the first of "name 2", "name 3"... that is not taken. */
function freeName(name, taken) {
  if (!taken.has(name)) return name;
  let n = 2;
  while (taken.has(`${name} ${n}`)) n++;
  return `${name} ${n}`;
}

/**
 * Spaces with their own cookies (`jar`) against the ones that exist: a space
 * already in that cookie jar is the one meant (an import run again); a name
 * another space has is never taken over, the new space gets a free one, so
 * no existing space changes cookies (#332). Returns { specs, tabs }, the
 * tabs with the name their space ends up with, and `found`, the jars some
 * existing space has.
 */
export function resolveJars(storeText, specs, tabs) {
  const spaces = [];
  try {
    for (const [, ws] of JSON.parse(storeText || "{}").data ?? []) {
      if (typeof ws?.name === "string") spaces.push({ name: ws.name, jar: ws.userContextId ?? 0 });
    }
  } catch (_) { /* nothing in the store yet */ }
  const found = new Set(spaces.map((s) => s.jar).filter(Boolean));
  const taken = new Set([...spaces, ...specs.filter((s) => !s.jar)].map((s) => s.name));
  const names = new Map();
  const out = [];
  for (const spec of specs) {
    if (!spec.jar) {
      out.push(spec);
      continue;
    }
    const was = spec.was ?? spec.name;
    const mine = spaces.filter((s) => s.jar === spec.jar);
    const home = mine.find((s) => s.name === was) ??
      mine.find((s) => s.name.startsWith(`${was} `)) ?? mine[0];
    const name = home?.name ?? freeName(was, taken);
    names.set(`${spec.jar} ${was}`, name);
    if (home) continue;
    taken.add(name);
    out.push({ ...spec, name });
  }
  return {
    specs: out,
    tabs: tabs.map((t) => t.jar ? { ...t, space: names.get(`${t.jar} ${t.space}`) ?? t.space } : t),
    found,
  };
}

function readSpaceStore(storeText) {
  let store = {};
  try {
    store = JSON.parse(storeText || "{}");
  } catch (_) { /* nothing in the store yet */ }
  const data = Array.isArray(store.data) ? store.data : [];
  const names = new Set();
  for (const [, ws] of data) {
    if (typeof ws?.name === "string") names.add(ws.name);
  }
  const count = Array.isArray(store.order) ? store.order.length : data.length;
  return { names, count };
}

/**
 * Imported tabs whose space could not be made (six spaces at most) go into
 * the space in front, in a folder named after their space, rather than
 * being dropped.
 */
export function tabsForRoom(tabs, allowed) {
  return tabs.map((tab) =>
    !tab.space || allowed.has(tab.space)
      ? tab
      : { ...tab, space: "", folder: tab.space, pinned: false }
  );
}

/** The specs whose space is not in the store yet, as many as six allow. */
export function missingSpaceSpecs(storeText, specs) {
  const { names, count } = readSpaceStore(storeText);
  let room = Math.max(0, MAX_SPACES - count);
  const out = [];
  for (const spec of specs) {
    const name = String(spec?.name ?? "").trim();
    if (!name || names.has(name) || room <= 0) continue;
    names.add(name);
    room--;
    out.push(spec);
  }
  return out;
}

/**
 * Icons (24 px grid, stroke only) and colours a space can have: the same as
 * hune-spaces/looks.ts, which keeps them for the browser window (a test
 * keeps the two lists equal; this page cannot import TypeScript).
 */
export const SPACE_ICONS = {
  gust: "M3 15c4-5 8-5 12-2s5 2 6 1M3 19c4-3 8-3 12-1M7 9c3-3 6-3 9-1",
  briefcase: "M4 8h16v11H4zM9 8V5.5h6V8M4 13h16",
  home: "M4.5 11 12 5l7.5 6v8.5h-15zM10 19.5v-5h4v5",
  book:
    "M5 5.5A2.5 2.5 0 0 1 7.5 3H18v15H7.5A2.5 2.5 0 0 0 5 20.5zM5 20.5A2.5 2.5 0 0 1 7.5 18H18",
  code: "m9 8-4 4 4 4M15 8l4 4-4 4M13 6l-2 12",
  leaf: "M5 19C5 11 11 5 19 5c0 8-6 14-14 14zM5 19l8-8",
  star:
    "m12 4 2.3 4.9 5.4.6-4 3.7 1.1 5.3L12 15.8l-4.8 2.7 1.1-5.3-4-3.7 5.4-.6z",
  heart:
    "M12 19s-7-4.3-7-9.4A3.7 3.7 0 0 1 12 7.4a3.7 3.7 0 0 1 7 2.2c0 5.1-7 9.4-7 9.4z",
  music:
    "M9 17.5V6l10-2v11.5M9 17.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM19 15.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0z",
  cart:
    "M3.5 4.5h2.2l2 10.5h10l2-7.5H6.6M9.5 19a1 1 0 1 1-2 0 1 1 0 0 1 2 0zM17.5 19a1 1 0 1 1-2 0 1 1 0 0 1 2 0z",
  plane: "M3.5 12.5 20.5 5l-7.5 17-2.6-7.4z",
  camera:
    "M4 8.5h3.5l2-2.5h5l2 2.5H20v10H4zM15.5 13a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0z",
  chat: "M5 5.5h14v10h-8l-4.5 3.5v-3.5H5z",
  game:
    "M8 9h8a4 4 0 0 1 0 8c-1.8 0-2.4-1.8-4-1.8S9.8 17 8 17a4 4 0 0 1 0-8zM8 11.3v3M6.5 12.8h3M15.5 12h.01M17 13.6h.01",
  coffee:
    "M5 9.5h11v4a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 11h1.3a2.2 2.2 0 0 1 0 4.4H16M8.5 4.5v2M11.5 4.5v2",
  sun:
    "M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4",
};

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

/**
 * The first spaces from the welcome's rows ({ name, color, icon }), in
 * order: names trimmed, blanks and repeats dropped, at most MAX_SPACES. An
 * unknown colour or icon is left out (the browser then picks its own).
 */
/** The value of a colour: a named one's, or a free "#rrggbb" as it is. */
export function spaceColorValue(color) {
  if (Object.hasOwn(SPACE_COLORS, color)) return SPACE_COLORS[color];
  return /^#[0-9a-f]{6}$/i.test(color ?? "") ? color : SPACE_COLORS.dusk;
}

export function spaceSpecs(rows) {
  const out = [];
  for (const r of rows) {
    const name = String(r.name ?? "").trim().slice(0, 40);
    if (!name || out.some((s) => s.name === name)) continue;
    const spec = { name };
    if (Object.hasOwn(SPACE_COLORS, r.color)) spec.color = r.color;
    // A free colour (RC6, A7): an exact "#rrggbb" from the colour picker.
    else if (/^#[0-9a-f]{6}$/i.test(r.color ?? "")) {
      spec.color = r.color.toLowerCase();
    }
    if (Object.hasOwn(SPACE_ICONS, r.icon)) spec.icon = r.icon;
    out.push(spec);
  }
  return out.slice(0, MAX_SPACES);
}

/**
 * The looks to keep once the spaces exist: `storeText` is the workspaces
 * pref (JSON, `data` a list of [id, workspace] pairs), `looks` the looks
 * already kept. Only specs that name a colour or an icon change anything.
 * Returns { looks, changed, waiting }: `waiting` counts the specs whose
 * space is not in the store yet.
 */
export function looksFromStore(storeText, specs, looks) {
  let store = {};
  try {
    store = JSON.parse(storeText || "{}");
  } catch (_) { /* nothing in the store yet */ }
  const byName = new Map();
  for (const [id, ws] of store.data ?? []) byName.set(ws?.name, id);
  const next = { ...looks };
  let changed = 0;
  let waiting = 0;
  for (const spec of specs) {
    if (!spec.color && !spec.icon) continue;
    const id = byName.get(spec.name);
    if (!id) {
      waiting++;
      continue;
    }
    const old = next[id] ?? { icon: "gust", color: "dusk", purpose: "other" };
    next[id] = {
      ...old,
      ...(spec.color ? { color: spec.color } : {}),
      ...(spec.icon ? { icon: spec.icon } : {}),
    };
    changed++;
  }
  return { looks: next, changed, waiting };
}

/**
 * Imported tabs (from Arc) with the id of the space they belong to, read in
 * the workspaces store by name. `waiting` counts the tabs whose space is not
 * in the store yet; a tab with no space name goes to the current space.
 */
export function tabsInSpaces(storeText, tabs) {
  let store = {};
  try {
    store = JSON.parse(storeText || "{}");
  } catch (_) { /* nothing in the store yet */ }
  const byName = new Map();
  for (const [id, ws] of store.data ?? []) byName.set(ws?.name, id);
  const placed = [];
  const missing = [];
  for (const tab of tabs) {
    if (!tab.space) {
      placed.push({ ...tab, spaceId: null });
    } else if (byName.has(tab.space)) {
      placed.push({ ...tab, spaceId: byName.get(tab.space) });
    } else {
      missing.push(tab);
    }
  }
  return { placed, waiting: missing.length, missing };
}

/** Tests only (hune.test.allowLocalIcons): this machine's own servers. */
function localAllowed() {
  return typeof Services !== "undefined" &&
    Services.prefs.getBoolPref(ALLOW_LOCAL_ICONS_PREF, false);
}

/**
 * The sites asked for an engine's icon when the engine has none: its own
 * public site only (see iconRequestAllowed; `allowLocal`, for tests, adds
 * this machine's own servers, never the local network).
 */
export function engineIconCandidates(prePath, { allowLocal = false } = {}) {
  if (!/^https?:\/\/[^/]+$/i.test(prePath ?? "")) return [];
  const u = new URL(prePath);
  if (!iconRequestAllowed(u.protocol.slice(0, -1), u.hostname, allowLocal)) {
    return [];
  }
  return [`${prePath}/favicon.ico`, `${prePath}/apple-touch-icon.png`];
}

const ICON_MAX_BYTES = 256 * 1024;
const PAGE_MAX_BYTES = 200_000;

/**
 * The address of the icon a home page names in its head
 * (`<link rel="icon" href>`, also "shortcut icon" and "apple-touch-icon"),
 * resolved against `base`; "" when it names none. Masks are not icons.
 */
export function iconLinkFromHtml(html, base) {
  const head = String(html).slice(0, PAGE_MAX_BYTES);
  for (const [tag] of head.matchAll(/<link\b[^>]*>/gi)) {
    const rel = /\brel\s*=\s*["']?([^"'>]+)/i.exec(tag)?.[1] ?? "";
    if (!/\bicon\b|apple-touch-icon/i.test(rel) || /mask-icon/i.test(rel)) {
      continue;
    }
    const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (!href) continue;
    try {
      const url = new URL(href, base);
      if (/^https?:$/.test(url.protocol)) return url.href;
    } catch (_) { /* the next link */ }
  }
  return "";
}

/**
 * An engine's icon as a data: address, asked from the engine's own site
 * when the search service has none: its usual icon files, then the icon its
 * home page names; null offline or when the site has none. Nothing is
 * stored in Hune's files. Only public hosts are asked; no cookie and no
 * referrer are sent; a redirect is not followed (it could lead anywhere);
 * every answer is read through a byte limit.
 */
export async function fetchEngineIcon(prePath, { allowLocal } = {}) {
  const local = allowLocal ?? localAllowed();
  const limit = withTimeout(12_000);
  try {
    return await fetchIcon(prePath, local, limit.signal);
  } finally {
    limit.done();
  }
}

async function fetchIcon(prePath, local, signal) {
  const get = (url) =>
    fetch(url, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "manual",
      signal,
    });
  // A public host, by name and by the addresses it resolves to; the test
  // allowance adds this machine only, never the local network.
  const allowed = async (url) => {
    try {
      const u = new URL(url);
      return await hostAllowed(u.protocol.slice(0, -1), u.hostname, local);
    } catch (_) {
      return false;
    }
  };
  const asData = async (url) => {
    if (!(await allowed(url))) return null;
    try {
      const res = await get(url);
      if (!res.ok) return null;
      const body = await readBounded(res, ICON_MAX_BYTES);
      if (!body || !/^image\//.test(body.type)) return null;
      return dataUrlOf(body.bytes, body.type);
    } catch (_) {
      return null;
    }
  };
  const candidates = engineIconCandidates(prePath, { allowLocal: local });
  for (const url of candidates) {
    const data = await asData(url);
    if (data) return data;
  }
  if (!candidates.length) return null;
  // Last: the icon the home page names in its head.
  try {
    if (!(await allowed(`${prePath}/`))) return null;
    const page = await get(`${prePath}/`);
    if (!page.ok) return null;
    const body = await readBounded(page, PAGE_MAX_BYTES);
    if (!body) return null;
    const html = new TextDecoder().decode(body.bytes);
    const named = iconLinkFromHtml(html, `${prePath}/`);
    if (named) return await asData(named);
  } catch (_) { /* the letter */ }
  return null;
}

/**
 * What closing the window with its own button does: during an import it
 * waits (or asks to cancel); otherwise it does what "Open Hune" does, with
 * the choices made and the defaults for the steps not reached (RC16, Thomas:
 * a close at the first step left Hune half set up). uBlock Origin follows
 * its box, ticked by default; the spaces of their step (Personal and Work
 * unless changed) are made on a first launch only: run again from Settings,
 * a close leaves the user's spaces as they are. Theme and language are
 * applied when chosen; nothing is imported without its button.
 */
export function closePlan({ importing, adblockTicked, firstRun }) {
  if (importing) return { ask: true, adblock: false, spaces: false };
  return { ask: false, adblock: !!adblockTicked, spaces: !!firstRun };
}

/** What happened at the last start, read by the QA run. */
export const lastRun = {
  opened: 0,
  closed: 0,
  browserWindowsAtOpen: -1,
  browserWindowsAtClose: -1,
  shot: "",
  /** Window types that opened while the tour was open (RC10, A1): none. */
  strayWindows: [],
  /** Command lines held back while the tour was open (RC10, A1). */
  deferred: 0,
  /** Windows already open when the tour opened (RC11, A1): none. */
  windowsAtOpen: [],
  /**
   * Windows open then but off every screen, not counted above (2026-12-09):
   * Firefox's graphics sanity test ("Test Page", 160 x 234, moved to
   * 1e8, 1e9 by SanityTestChecks) runs at a profile's first start.
   */
  offScreenAtOpen: [],
};

/**
 * Whether a window lies wholly outside the screen it is nearest to, so
 * nobody can see it. `screen` is its avail rectangle.
 */
export function offScreen(
  { x, y, w, h },
  { left, top, width, height },
) {
  return x >= left + width || y >= top + height || x + w <= left ||
    y + h <= top;
}

const pending = {
  tabs: [],
  spaces: null,
  appendSpaces: [],
  spaceTabs: [],
  /** Cookie jars made by an import for the spaces waiting here. */
  jars: [],
  watching: false,
};
let tourOpen = false;

function browserWindows() {
  let n = 0;
  for (const _ of Services.wm.getEnumerator("navigator:browser")) n++;
  return n;
}

function automated() {
  if (Services.env.exists("MOZ_MARIONETTE")) return true;
  try {
    return ChromeUtils.importESModule(
      "chrome://remote/content/components/Marionette.sys.mjs",
    ).Marionette.enabled === true;
  } catch (_) {
    return false;
  }
}

function headless() {
  if (Services.env.get("MOZ_HEADLESS") === "1") return true;
  try {
    return Cc["@mozilla.org/gfx/info;1"].getService(Ci.nsIGfxInfo)
      .isHeadless === true;
  } catch (_) {
    return false;
  }
}

/** Tests only: a picture of the window as a PNG file, then close it. */
function testHooks(win) {
  const ms = Services.prefs.getIntPref(TEST_CLOSE_PREF, 0);
  if (ms <= 0) return;
  const shot = Services.prefs.getStringPref(TEST_SHOT_PREF, "");
  win.addEventListener("load", () => {
    win.setTimeout(async () => {
      try {
        if (shot) {
          const bitmap = await win.browsingContext.currentWindowGlobal
            .drawSnapshot(null, 1, "white");
          const canvas = win.document.createElementNS(
            "http://www.w3.org/1999/xhtml",
            "canvas",
          );
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          canvas.getContext("2d").drawImage(bitmap, 0, 0);
          const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
          await IOUtils.write(shot, new Uint8Array(await blob.arrayBuffer()));
          lastRun.shot = shot;
        }
      } catch (e) {
        console.error(TAG, "test picture", e);
      }
      // As the window's own close button does: the page may hold it open
      // a moment to apply the choices.
      const close = new win.Event("close", { cancelable: true });
      if (win.dispatchEvent(close)) win.close();
    }, ms);
  }, { once: true });
}

/**
 * Opens the window and returns once it has closed. If it cannot open, the
 * welcome is not marked as shown, so hune-theme opens it in the first tab.
 */
export function openModal() {
  Services.prefs.setBoolPref(SHOWN_PREF, true);
  lastRun.opened = Date.now();
  lastRun.browserWindowsAtOpen = browserWindows();
  lastRun.windowsAtOpen = [];
  lastRun.offScreenAtOpen = [];
  for (const w of Services.wm.getEnumerator(null)) {
    const what = w.document?.documentElement?.getAttribute("windowtype") ||
      String(w.location?.href ?? "");
    const s = w.screen;
    const hidden = !!s && offScreen(
      { x: w.screenX, y: w.screenY, w: w.outerWidth, h: w.outerHeight },
      {
        left: s.availLeft,
        top: s.availTop,
        width: s.availWidth,
        height: s.availHeight,
      },
    );
    (hidden ? lastRun.offScreenAtOpen : lastRun.windowsAtOpen).push(what);
  }
  lastRun.strayWindows = [];
  let tour = null;
  const observer = (subject, topic) => {
    if (topic !== "domwindowopened") return;
    if (!tour) {
      tour = subject;
      testHooks(subject);
      return;
    }
    subject.addEventListener("load", () => {
      // An extension's hidden background window is not a window the user
      // sees (uBlock Origin, installed during the tour).
      if (subject.location.href === "chrome://extensions/content/dummy.xhtml") {
        return;
      }
      lastRun.strayWindows.push(
        subject.document.documentElement.getAttribute("windowtype") ||
          subject.location.href,
      );
    }, { once: true });
  };
  Services.ww.registerNotification(observer);
  tourOpen = true;
  // Closing the only window must not end the application: the browser
  // window opens right after.
  Services.startup.enterLastWindowClosingSurvivalArea();
  try {
    Services.ww.openWindow(
      null,
      WINDOW_URL,
      "_blank",
      `${FEATURES},modal`,
      null,
    );
  } catch (e) {
    console.error(TAG, "window", e);
    Services.prefs.setBoolPref(SHOWN_PREF, false);
    lastRun.opened = 0;
    return false;
  } finally {
    tourOpen = false;
    Services.ww.unregisterNotification(observer);
    Services.startup.exitLastWindowClosingSurvivalArea();
  }
  lastRun.closed = Date.now();
  lastRun.browserWindowsAtClose = browserWindows();
  // Closed with its own button or finished: it does not come back by itself.
  Services.prefs.setBoolPref(DONE_PREF, true);
  return true;
}

function deferRemote(cmdLine) {
  const args = [];
  for (let i = 0; i < cmdLine.length; i++) args.push(cmdLine.getArgument(i));
  cmdLine.preventDefault = true;
  lastRun.deferred++;
  const urls = urlsFromArgs(args);
  if (urls.length) {
    addTabs(urls.map((url) => ({ url, title: url, pinned: false })));
  }
}

function onCommandLine(cmdLine) {
  const initialLaunch =
    cmdLine.state === Ci.nsICommandLine.STATE_INITIAL_LAUNCH;
  if (remoteAction({ tourOpen, initialLaunch }) === "defer") {
    deferRemote(cmdLine);
    return;
  }
  if (opensNow(initialLaunch)) {
    openModal();
    return;
  }
  ChromeUtils.importESModule("resource://hune-modules/HuneLinkStart.sys.mjs")
    .onLinkCommandLine(cmdLine);
}

function opensNow(initialLaunch) {
  return shouldOpen({
    done: Services.prefs.getBoolPref(DONE_PREF, false),
    shown: Services.prefs.getBoolPref(SHOWN_PREF, false),
    mode: Services.prefs.getStringPref(WINDOW_PREF, "auto"),
    initialLaunch,
    automation: automated(),
    headless: headless(),
  });
}

/**
 * Called once at startup by NoranekoStartup.sys.mts, which BrowserGlue
 * imports first thing: before its "app-startup" opens the early blank
 * window, and before the command line is handled.
 */
export function register() {
  try {
    holdBlankWindow(Services.prefs.getDefaultBranch(""), opensNow(true));
  } catch (e) {
    console.error(TAG, "early blank window", e);
  }
  const handler = {
    handle(cmdLine) {
      try {
        onCommandLine(cmdLine);
      } catch (e) {
        console.error(TAG, e);
      }
    },
    helpInfo: "",
    QueryInterface: ChromeUtils.generateQI(["nsICommandLineHandler"]),
  };
  Components.manager.QueryInterface(Ci.nsIComponentRegistrar).registerFactory(
    Services.uuid.generateUUID(),
    "Hune first launch window",
    HANDLER_CONTRACT,
    { createInstance: (iid) => handler.QueryInterface(iid) },
  );
  Services.catMan.addCategoryEntry(
    "command-line-handler",
    HANDLER_ENTRY,
    HANDLER_CONTRACT,
    false,
    true,
  );
}

/** "Run the welcome again" (Settings): the same window, beside the browser. */
export function openWindow() {
  const parent = Services.wm.getMostRecentBrowserWindow();
  return Services.ww.openWindow(parent, WINDOW_URL, "_blank", FEATURES, null);
}

/** The first browser window that has finished starting, or null. */
function readyBrowserWindow() {
  for (const win of Services.wm.getEnumerator("navigator:browser")) {
    if (win.gBrowserInit?.delayedStartupFinished && !win.closed) return win;
  }
  return null;
}

/** Imported tabs, sleeping until selected; pinned ones stay pinned. */
export function openTabs(win, tabs, onOpened) {
  const principal = Services.scriptSecurityManager.getSystemPrincipal();
  let count = 0;
  const folders = new Map();
  for (const tab of tabs.slice(0, MAX_TABS)) {
    try {
      const added = win.gBrowser.addTab(tab.url, {
        createLazyBrowser: true,
        lazyTabTitle: tab.title,
        triggeringPrincipal: principal,
        skipAnimation: true,
        inBackground: true,
        ...(tab.jar ? { userContextId: tab.jar } : {}),
      });
      if (tab.spaceId) added.setAttribute(WORKSPACE_TAB_ATTRIBUTE, tab.spaceId);
      if (tab.pinned) win.gBrowser.pinTab(added);
      if (tab.folder && !tab.pinned) {
        const key = `${tab.spaceId ?? ""}
${tab.folder}`;
        if (!folders.has(key)) folders.set(key, { label: tab.folder, tabs: [] });
        folders.get(key).tabs.push(added);
      }
      count++;
      if (onOpened) {
        try {
          onOpened(tab);
        } catch (_) { /* the tab is open; the callback has no say */ }
      }
    } catch (_) { /* one bad entry does not stop the others */ }
  }
  // A folder is a tab group (pinned tabs cannot be grouped); folders do not
  // nest, the importers give the top-level folder only (#169).
  for (const { label, tabs: members } of folders.values()) {
    try {
      const group = win.gBrowser.addTabGroup(members, { label, insertBefore: members[0] });
      if (group) group.collapsed = true;
    } catch (_) { /* the tabs stay, ungrouped */ }
  }
  return count;
}

/**
 * Sends the first spaces once the spaces bar is drawn (up to 10 s).
 * `append` only adds the missing names, without renaming an existing space;
 * its looks and tabs are limited to the spaces that exist or are added.
 * `jars`: the cookie jars made for these spaces; one whose space cannot be
 * made (six at most) is removed with its cookies, rather than kept unseen.
 */
function sendSpaces(
  win,
  specs,
  tabs = [],
  append = false,
  jars = [],
  tries = 0,
) {
  if (win.closed) return;
  if (!win.document.getElementById("hune-spaces") && tries < 40) {
    win.setTimeout(
      () => sendSpaces(win, specs, tabs, append, jars, tries + 1),
      250,
    );
    return;
  }
  const storeText = Services.prefs.getStringPref(WORKSPACES_PREF, "{}");
  let found = new Set();
  if (jars.length) ({ specs, tabs, found } = resolveJars(storeText, specs, tabs));
  let toSend = specs;
  if (append) {
    const { names } = readSpaceStore(storeText);
    toSend = missingSpaceSpecs(storeText, specs);
    const allowed = new Set(names);
    for (const spec of toSend) allowed.add(spec.name);
    if (tabs.length) tabs = tabsForRoom(tabs, allowed);
  } else if (tabs.length) {
    tabs = tabsForRoom(tabs, new Set(specs.map((s) => s.name)));
  }
  const sent = toSend.filter((s) => s.jar);
  const lost = new Set(jars.filter((j) => !found.has(j) && !sent.some((s) => s.jar === j)));
  if (lost.size) {
    tabs = tabs.map((t) => lost.has(t.jar) ? { ...t, jar: 0 } : t);
    removeJars(lost);
  }
  if (toSend.length) {
    const names = toSend.map((s) => s.name);
    const detail = {
      ...(append ? { append: true } : {}),
      names,
      ...(sent.length ? { jars: Object.fromEntries(sent.map((s) => [s.name, s.jar])) } : {}),
    };
    win.dispatchEvent(
      new win.CustomEvent(SPACES_EVENT, {
        detail: JSON.stringify(append || sent.length ? detail : names),
      }),
    );
    if (toSend.some((s) => s.color || s.icon)) keepLooks(win, toSend);
  }
  if (tabs.length) placeSpaceTabs(win, tabs);
}

/** Removes cookie jars made for spaces that could not be, and their cookies. */
function removeJars(jars) {
  try {
    const { ContextualIdentityService } = ChromeUtils.importESModule(
      "moz-src:///toolkit/components/contextualidentity/ContextualIdentityService.sys.mjs",
    );
    for (const jar of jars) ContextualIdentityService.remove(jar);
  } catch (e) {
    console.error(TAG, "containers", e);
  }
}

/** Keeps the keys of the tabs really opened in `seenPref` (JSON list). */
function saveSeenKeys(seenPref, tabs) {
  const added = tabs.map((t) => t.key).filter((k) => typeof k === "string");
  if (!added.length) return;
  let seen = [];
  try {
    seen = JSON.parse(Services.prefs.getStringPref(seenPref, "[]"));
  } catch (_) { /* nothing kept yet */ }
  Services.prefs.setStringPref(
    seenPref,
    JSON.stringify(mergeArcSeen(seen, added)),
  );
}

/**
 * Opens the imported tabs in their spaces once the spaces are in the store
 * (up to 10 s). The keys of the tabs really opened go to the pref each tab
 * names (`seenPref`, see setupSpaces).
 */
function placeSpaceTabs(win, tabs, tries = 0) {
  const r = tabsInSpaces(
    Services.prefs.getStringPref(WORKSPACES_PREF, "{}"),
    tabs,
  );
  if (r.waiting && tries < 40 && !win.closed) {
    win.setTimeout(() => placeSpaceTabs(win, tabs, tries + 1), 250);
    return;
  }
  if (!win.closed) {
    // A space still not made after 10 s: its tabs open in the current space,
    // in a folder of its name, rather than being dropped.
    const lost = r.missing.map((tab) => ({
      ...tab,
      space: "",
      spaceId: null,
      folder: tab.space,
      pinned: false,
    }));
    const opened = [];
    openTabs(win, [...r.placed, ...lost], (tab) => opened.push(tab));
    const byPref = new Map();
    for (const tab of opened) {
      if (!tab.seenPref) continue;
      if (!byPref.has(tab.seenPref)) byPref.set(tab.seenPref, []);
      byPref.get(tab.seenPref).push(tab);
    }
    for (const [pref, list] of byPref) {
      try {
        saveSeenKeys(pref, list);
      } catch (e) {
        console.error(TAG, "seen tabs", e);
      }
    }
  }
}

/**
 * hune-spaces makes the spaces from their names; the colour and icon the
 * user chose are written into the looks once the spaces are in the
 * workspaces store (up to 10 s).
 */
function keepLooks(win, specs, tries = 0) {
  const r = looksFromStore(
    Services.prefs.getStringPref(WORKSPACES_PREF, "{}"),
    specs,
    parseLooks(Services.prefs.getStringPref(LOOKS_PREF, "{}")),
  );
  if (r.waiting && tries < 40 && !win.closed) {
    win.setTimeout(() => keepLooks(win, specs, tries + 1), 250);
    return;
  }
  if (r.changed) {
    Services.prefs.setStringPref(LOOKS_PREF, JSON.stringify(r.looks));
  }
}

function parseLooks(text) {
  try {
    const looks = JSON.parse(text || "{}");
    return looks && typeof looks === "object" && !Array.isArray(looks)
      ? looks
      : {};
  } catch (_) {
    return {};
  }
}

function applyPending(win) {
  const tabs = pending.tabs.splice(0);
  if (tabs.length) openTabs(win, tabs);
  const tourSpecs = pending.spaces;
  pending.spaces = null;
  const extraSpecs = pending.appendSpaces.splice(0);
  let specs = tourSpecs;
  let append = false;
  if (tourSpecs?.length) {
    // The user's tour spaces come first and keep their names; imported ones fill the slots left.
    specs = mergeSpaceSpecs(tourSpecs, extraSpecs);
  } else if (extraSpecs.length) {
    specs = extraSpecs;
    append = true;
  }
  const spaceTabs = pending.spaceTabs.splice(0);
  const jars = pending.jars.splice(0);
  if (specs?.length) sendSpaces(win, specs, spaceTabs, append, jars);
}

function watch() {
  if (pending.watching) return;
  pending.watching = true;
  const observer = (subject) => {
    Services.obs.removeObserver(observer, "browser-delayed-startup-finished");
    pending.watching = false;
    applyPending(subject);
  };
  Services.obs.addObserver(observer, "browser-delayed-startup-finished");
}

function deliver() {
  const win = readyBrowserWindow();
  if (win) applyPending(win);
  else watch();
}

/** Tabs read by the importer: now, or in the browser window once it opens. */
export function addTabs(tabs) {
  pending.tabs.push(...tabs.slice(0, MAX_TABS));
  deliver();
  return Math.min(tabs.length, MAX_TABS);
}

/**
 * The imported tabs waiting for the window: `waiting` then `tabs` (each
 * given `seenPref`), without a tab twice: the same key for the same pref,
 * or for tabs without a key the same space, folder, address and pinning.
 * At most MAX_TABS.
 */
export function waitingSpaceTabs(waiting, tabs, seenPref = "") {
  const out = [];
  const seen = new Set();
  for (const tab of [...waiting, ...tabs.map((t) => ({ ...t, seenPref }))]) {
    const id = typeof tab.key === "string" && tab.key
      ? JSON.stringify(["key", tab.seenPref ?? "", tab.key])
      : JSON.stringify(["tab", tab.space ?? "", tab.folder ?? "", tab.url, !!tab.pinned, tab.jar ?? 0]);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(tab);
    if (out.length >= MAX_TABS) break;
  }
  return out;
}

/**
 * The first spaces: now, or in the browser window once it opens.
 * `options.append`: an import's spaces, added without renaming or changing
 * the existing ones. `options.seenPref`: a pref where the keys of the tabs
 * really opened are kept once they are placed. A space's `jar` is the
 * cookie jar (container) it gets, made and filled by the import; its tabs
 * carry it too (#332).
 */
export function setupSpaces(spaces, tabs = [], options = {}) {
  const specs = mergeSpaceSpecs(spaces, []);
  if (!specs.length) return;
  const append = options?.append === true;
  pending.jars.push(...spaces.flatMap((s) => s?.jar ? [s.jar] : []));
  if (append) {
    if (pending.spaces) {
      pending.spaces = mergeSpaceSpecs(pending.spaces, specs);
    } else {
      pending.appendSpaces = mergeSpaceSpecs(pending.appendSpaces, specs);
    }
  } else {
    pending.spaces = mergeSpaceSpecs(specs, pending.appendSpaces);
    pending.appendSpaces = [];
  }
  if (tabs.length) {
    // Several imports before the window opened (Arc then Zen, two Zen
    // profiles in the tour): each adds to the tabs already waiting, in
    // order, and each tab keeps the pref its keys go to.
    const seenPref = typeof options?.seenPref === "string" ? options.seenPref : "";
    pending.spaceTabs = waitingSpaceTabs(pending.spaceTabs, tabs, seenPref);
  }
  deliver();
}

export const HuneFirstRun = {
  register,
  openWindow,
  addTabs,
  setupSpaces,
  lastRun,
};
