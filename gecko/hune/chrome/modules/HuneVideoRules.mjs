// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko; the logic is tested by hune/video_rules_test.ts
//
// Ads in YouTube's videos (#407, docs/blocker.md), the part without Gecko:
// which rules of the lists Hune applies there, and in what form. YouTube
// sends a video's ads as data, next to the video's own; the lists name that
// data, and Hune takes it out before the player reads it.
//
// A list can only take ads out, by the four names of AD_NAMES. It cannot take
// out anything else, add a value, bring code of its own, or name another
// site: whatever is not in the small forms below is left out. Hune's own code,
// written from the documented syntax of the lists: no code of another blocker.

import { patternReach, rulesOf, scriptArguments } from "./HuneBlockerCore.mjs";

/** The pages concerned, named in full: no parent, no "youtube.*". */
export const VIDEO_HOSTS = [
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "www.youtube-nocookie.com",
];

/**
 * All a list may take out, whatever its rule says: YouTube's own names for the
 * ads of a video (the three first), and the mark of an ad among Shorts.
 */
const AD_NAMES = new Set(["playerAds", "adPlacements", "adSlots", "isAd"]);
/** Words of the lists' authors for a rule's rank, not names to take out. */
const RANKS = new Set(["important", "legacyImportant"]);

/** More than the lists need, few enough to cost nothing. For one page. */
const MAX_RULES = 60;
const MAX_ALL_PATHS = 120;
/** Paths through every item of a list, and names looked for everywhere. */
const MAX_ALL_WIDE = 20;
/** The same for JSON.parse, which the page calls all the time. */
const MAX_PARSE_WIDE = 4;
const MAX_PATHS = 30;
const MAX_DEPTH = 12;
const MAX_PATTERN = 120;
/** "?" and "|" in a pattern: each can double the ways to read an address. */
const MAX_CHOICES = 4;

const NAME = /^[\w$-]{1,80}$/;
const FORBIDDEN = /^(__proto__|prototype|constructor)$/;

const isWide = (step) => step === "[]" || step === "[-]";

/**
 * "a.[].b" as steps, or null. "[-]": the array's item goes, not the name; only
 * for an item marked as an ad.
 */
function path(text) {
  const steps = text.split(".");
  if (steps.length > MAX_DEPTH || !AD_NAMES.has(steps.at(-1))) return null;
  const wide = steps.filter(isWide);
  if (wide.length > 1 || wide[0] === "[-]" && steps.at(-1) !== "isAd") {
    return null;
  }
  const good = steps.every((s) =>
    isWide(s) || (NAME.test(s) && !FORBIDDEN.test(s))
  );
  return good ? steps : null;
}

/** Space-separated paths; null when one of them is not understood. */
function paths(text) {
  const all = (text ?? "").split(/\s+/)
    .filter((p) => p && !RANKS.has(p)).map(path);
  return all.length <= MAX_PATHS && all.every(Boolean) ? all : null;
}

/**
 * The part of an address a rule asks for: { text } or { re }. A regular
 * expression must run in a time bounded by the address: no group repeated,
 * no look-around, no back reference, a few choices and one repetition of free
 * length at most, which starts at one place (a word of its own, or the start).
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
  const anchored = re[0] === "^" && !bare.includes("|");
  if (!anchored && patternReach(re) === null) return null;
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
    if (!AD_NAMES.has(key)) return null;
    if (!/^"[\w$-]+"$/.test(b) || more.length !== 1) return null;
    const url = addressPattern(more[0]);
    return url && { on: renamed[1] ? "fetch" : "xhr", url, key };
  }
  return null;
}

/** The pages of VIDEO_HOSTS a rule is for: "youtube.com" is each of its pages. */
const ruled = (domain) =>
  /^(www\.|m\.|music\.)?youtube(-nocookie)?\.com$/.test(domain)
    ? VIDEO_HOSTS.filter((h) => h === domain || h.endsWith("." + domain))
    : [];

/** The same for an exception, which may be wider: "youtube.*", "*", none. */
const excepted = (domain) =>
  VIDEO_HOSTS.filter((h) => {
    if (domain === "*") return true;
    const [host, name] = domain.endsWith(".*")
      ? [h.replace(/\.com$/, ""), domain.slice(0, -2)]
      : [h, domain];
    return host === name || host.endsWith("." + name);
  });

/** The first rules within the limits for one page. */
function within(rules) {
  const kept = [];
  let paths = 0;
  let wide = 0;
  let parsed = 0;
  for (const rule of rules) {
    const take = rule.take ?? [];
    const broad = take.filter((steps) => steps.some(isWide)).length +
      (rule.key ? 1 : 0);
    if (
      kept.length === MAX_RULES || paths + take.length > MAX_ALL_PATHS ||
      wide + broad > MAX_ALL_WIDE ||
      rule.on === "parse" && parsed + broad > MAX_PARSE_WIDE
    ) continue;
    paths += take.length;
    wide += broad;
    if (rule.on === "parse") parsed += broad;
    kept.push(rule);
  }
  return kept;
}

/** The rules of each page of VIDEO_HOSTS, as JSON text: {host: [rules]}. */
export function videoTable(texts) {
  const rules = Object.fromEntries(VIDEO_HOSTS.map((h) => [h, new Map()]));
  const except = Object.fromEntries(VIDEO_HOSTS.map((h) => [h, new Set()]));
  for (const text of texts) {
    for (const line of rulesOf(text)) {
      const m = /^([^#\s]*)#(@?)#(\+js\(.*\))$/.exec(line);
      if (!m) continue;
      const domains = m[1].split(",").filter(Boolean);
      const named = domains.filter((d) => d[0] !== "~");
      const not = domains.filter((d) => d[0] === "~")
        .flatMap((d) => excepted(d.slice(1)));
      const hosts = m[2]
        ? (named.length ? named.flatMap(excepted) : VIDEO_HOSTS)
        : named.flatMap(ruled);
      if (!hosts.length) continue;
      const rule = m[2] ? null : videoRule(m[3]);
      for (const host of new Set(hosts)) {
        if (not.includes(host)) continue;
        if (m[2]) except[host].add(m[3]);
        else if (rule) rules[host].set(m[3], rule);
      }
    }
  }
  const out = {};
  for (const host of VIDEO_HOSTS) {
    if (except[host].has("+js()")) continue;
    const kept = within(
      [...rules[host]].filter(([raw]) => !except[host].has(raw))
        .map(([, rule]) => rule),
    );
    if (kept.length) out[host] = kept;
  }
  return JSON.stringify(out);
}
