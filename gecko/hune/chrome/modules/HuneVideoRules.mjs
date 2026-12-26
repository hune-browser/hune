// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko; the logic is tested by hune/video_rules_test.ts
//
// Ads in YouTube's videos (#407, docs/blocker.md), the part without Gecko:
// which rules of the lists Hune applies there, and in what form. YouTube
// sends a video's ads as data, next to the video's own; the lists name that
// data, and Hune takes it out before the player reads it.
//
// A list can only take something out, or shorten one of the page's own
// waits. It cannot add a value, change what the page sends, bring code of its
// own, or name another site: whatever is not in the small forms below is left
// out. Hune's own code, written from
// the documented syntax of the lists: no code of another blocker.

import { rulesOf, scriptArguments } from "./HuneBlockerCore.mjs";

/** The pages concerned, named in full: no parent, no "youtube.*". */
export const VIDEO_HOSTS = [
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "www.youtube-nocookie.com",
];

/** More than the lists need, few enough to cost nothing. */
const MAX_RULES = 60;
const MAX_PATHS = 30;
const MAX_DEPTH = 12;
const MAX_PATTERN = 120;
/** Steps of a path that go through everything at their level. */
const MAX_WIDE = 3;
/** "?" and "|" in a pattern: each can double the ways to read an address. */
const MAX_CHOICES = 4;

const NAME = /^[\w$-]{1,80}$/;
const FORBIDDEN = /^(__proto__|prototype|constructor)$/;

/** "a.[].b" as steps, or null. "[-]": the array's item goes, not the name. */
function path(text) {
  const steps = text.split(".");
  if (steps.length > MAX_DEPTH) return null;
  const good = steps.every((s) =>
    s === "[]" || s === "[-]" || s === "{}" || s === "*" ||
    (NAME.test(s) && !FORBIDDEN.test(s))
  );
  const wide = steps.filter((s) => /^[[{*]/.test(s)).length;
  return good && wide <= MAX_WIDE && NAME.test(steps.at(-1)) ? steps : null;
}

/** Space-separated paths; null when one of them is not understood. */
function paths(text) {
  const all = (text ?? "").split(/\s+/).filter(Boolean).map(path);
  return all.length <= MAX_PATHS && all.every(Boolean) ? all : null;
}

/**
 * The part of an address a rule asks for: { text } or { re }. A regular
 * expression must run in a time bounded by the address: no group repeated,
 * no look-around, no back reference, one repetition of free length and a few
 * choices at most.
 */
export function addressPattern(raw) {
  const text = raw.replace(/^url:/, "");
  if (!text || text.length > MAX_PATTERN || /\s/.test(text)) return null;
  const re = /^\/(.+)\/$/.exec(text)?.[1];
  if (!re) return /^[\w:]+:/.test(text) ? null : { text };
  const bare = re.replace(/\\./g, "x").replace(/\[[^\]]*\]/g, "x");
  if (
    /\(\?[^:]/.test(bare) || /\)[*+{]/.test(bare) || /\\[1-9k]/.test(re) ||
    (bare.match(/[*+]|\{\d+,\d*\}/g) ?? []).length > 1 ||
    (bare.replaceAll("(?:", "(").match(/[?|]/g) ?? []).length > MAX_CHOICES
  ) return null;
  try {
    new RegExp(re);
  } catch {
    return null;
  }
  return { re };
}

/**
 * A `+js(…)` rule as data for the page, or null:
 *   { on: "name", name, take }   window[name], as the page sets it
 *   { on: "parse", take }        what JSON.parse gives the page
 *   { on: "fetch" | "xhr", url, take | key }  the answer to a request
 *   { on: "timer", text, delay, by }  a wait of the page of exactly this
 *     length, started with a function whose source holds this text
 * `take`: the paths to take out; `key`: a name, wherever it is.
 */
export function videoRule(selector) {
  const args = scriptArguments(/^\+js\((.*)\)$/.exec(selector)?.[1] ?? "");
  if (!args?.length) return null;
  const [full, a = "", b = "", ...more] = args;
  const name = full.replace(/\.js$/, "");
  if (name === "set" || name === "set-constant") {
    if (b !== "undefined" || more.length) return null;
    const steps = path(a);
    if (!steps || steps.length < 2 || !steps.every((s) => NAME.test(s))) {
      return null;
    }
    return { on: "name", name: steps[0], take: [steps.slice(1)] };
  }
  if (name === "json-prune") {
    const take = paths(a);
    return take?.length && !b && !more.length ? { on: "parse", take } : null;
  }
  if (/^(nano-stb|nano-setTimeout-booster|adjust-setTimeout)$/.test(name)) {
    const by = Number(more[0]);
    if (!a || a.length > MAX_PATTERN || a[0] === "/" || a[0] === "!") {
      return null;
    }
    if (!/^[1-9]\d{3,5}$/.test(b) || more.length !== 1) return null;
    if (!(by >= 0.001 && by < 1)) return null;
    return { on: "timer", text: a, delay: Number(b), by };
  }
  const pruned = /^json-prune-(fetch|xhr)-response$/.exec(name);
  if (pruned) {
    const take = paths(a);
    if (!take?.length || b || more.length !== 2) return null;
    if (more[0] !== "propsToMatch") return null;
    const url = addressPattern(more[1]);
    return url && { on: pruned[1], url, take };
  }
  // `"adSlots"` renamed to `"no_ads"`: for the player, taken out.
  const renamed =
    /^trusted-(?:(rpfr|replace-fetch-response)|replace-xhr-response)$/
      .exec(name);
  if (renamed) {
    const key = /^"([\w$-]+)"$/.exec(a)?.[1];
    if (!key || FORBIDDEN.test(key)) return null;
    if (!/^"[\w$-]+"$/.test(b) || more.length !== 1) return null;
    const url = addressPattern(more[0]);
    return url && { on: renamed[1] ? "fetch" : "xhr", url, key };
  }
  return null;
}

/** The rules of each page of VIDEO_HOSTS, as JSON text: {host: [rules]}. */
export function videoTable(texts) {
  const rules = Object.fromEntries(VIDEO_HOSTS.map((h) => [h, new Map()]));
  const except = Object.fromEntries(VIDEO_HOSTS.map((h) => [h, new Set()]));
  /** A rule for "youtube.com" is one for each of its pages. */
  const concerned = (domain) =>
    /^(www\.|m\.|music\.)?youtube(-nocookie)?\.com$/.test(domain)
      ? VIDEO_HOSTS.filter((h) => h === domain || h.endsWith("." + domain))
      : [];
  for (const text of texts) {
    for (const line of rulesOf(text)) {
      const m = /^([^#\s]*youtube[^#\s]*)#(@?)#(\+js\(.*\))$/.exec(line);
      if (!m) continue;
      const domains = m[1].split(",");
      const rule = m[2] ? null : videoRule(m[3]);
      if (!m[2] && !rule) continue;
      for (const host of new Set(domains.flatMap(concerned))) {
        if (m[2]) except[host].add(m[3]);
        else if (rules[host].size < MAX_RULES) rules[host].set(m[3], rule);
      }
      for (const d of domains) {
        if (d[0] !== "~") continue;
        for (const host of concerned(d.slice(1))) except[host].add(m[3]);
      }
    }
  }
  const out = {};
  for (const host of VIDEO_HOSTS) {
    if (except[host].has("+js()")) continue;
    const kept = [...rules[host]].filter(([raw]) => !except[host].has(raw));
    if (kept.length) out[host] = kept.map(([, rule]) => rule);
  }
  return JSON.stringify(out);
}
