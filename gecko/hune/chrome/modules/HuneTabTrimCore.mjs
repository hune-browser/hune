// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko; tested by hune/tab_trim_test.ts
//
// Which page processes give their memory back (HuneTabTrim.sys.mjs). Pure:
// no browser global here.

/** Why this tab is left alone, or null when it was left for `afterMs`. */
export function keptBecause(tab, now, afterMs) {
  if (tab.visible) return "visible";
  if (tab.awake) return "kept awake";
  if (tab.loading) return "loading";
  if (tab.sound) return "sound";
  if (tab.pictureInPicture) return "picture-in-picture";
  if (tab.call) return "call or capture";
  if (now - tab.lastUsed < afterMs) return "used lately";
  return null;
}

/**
 * The processes that can give memory back now, the longest unused first. A
 * process holds every tab and frame of its site: one tab to leave alone, or a
 * page outside the tabs (`others`: a peek, a panel), keeps the whole process.
 * `done`: per process, the last use of its tabs when it last gave memory back.
 * It gives back again only once one of them was used since.
 */
export function processesToTrim(tabs, others, done, now, afterMs) {
  const byId = new Map();
  for (const tab of tabs) {
    const kept = keptBecause(tab, now, afterMs) !== null;
    for (const id of tab.processes) {
      const p = byId.get(id) ?? { id, tabs: [], lastUsed: 0, kept: false };
      p.tabs.push(tab);
      p.lastUsed = Math.max(p.lastUsed, tab.lastUsed);
      p.kept ||= kept;
      byId.set(id, p);
    }
  }
  return [...byId.values()]
    .filter((p) =>
      !p.kept && !others.has(p.id) && !(p.lastUsed <= done.get(p.id))
    )
    .sort((a, b) => a.lastUsed - b.lastUsed);
}
