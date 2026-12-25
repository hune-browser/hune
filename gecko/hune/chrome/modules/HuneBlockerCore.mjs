// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko; the logic is tested by hune/blocker_test.ts
//
// Hune's blocker (#407), the part without Gecko: filter lists in, two files
// out. The network rules go to Gecko's own request classifier as text; the
// hiding rules become small lookup tables that pages read. Hune's own code,
// written from the documented syntax of the lists: no code of another
// blocker. Run by HuneBlocker.worker.mjs, tested by hune/blocker_test.ts.

/** Raised when the files' format changes: the lists are compiled again. */
export const FORMAT = 3;

const UBO = "https://ublockorigin.github.io/uAssets/filters/";
const DAY = 24 * 60 * 60 * 1000;

/**
 * The lists, downloaded by each user from their authors (never shipped with
 * Hune). `every` follows the lists' own "Expires" line. Licences:
 * docs/blocker.md.
 */
export const LISTS = [
  { id: "easylist", url: "https://easylist.to/easylist/easylist.txt", every: 4 * DAY },
  { id: "easyprivacy", url: "https://easylist.to/easylist/easyprivacy.txt", every: 4 * DAY },
  { id: "ublock-filters", url: UBO + "filters.min.txt", every: 4 * DAY },
  { id: "ublock-privacy", url: UBO + "privacy.min.txt", every: 4 * DAY },
  { id: "ublock-badware", url: UBO + "badware.min.txt", every: 4 * DAY },
  { id: "ublock-unbreak", url: UBO + "unbreak.min.txt", every: DAY },
  { id: "ublock-quick-fixes", url: UBO + "quick-fixes.min.txt", every: DAY },
];

/** Shards of each table: one page reads a few, never the whole table. */
export const SHARDS = 256;
/** Inline script rules in one table. */
const SCRIPTS = 32;
/** Bits of the filter that says "no rule for this class or id". */
export const FILTER_BITS = 1 << 19;

/** FNV-1a over UTF-16 units: the same in the worker and in pages. */
export function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  }
  return h >>> 0;
}

/** The host and its parents, then its entity forms ("example.*"). */
export function hostKeys(host) {
  const keys = [];
  const parts = host.split(".");
  for (let i = 0; i < parts.length; i++) keys.push(parts.slice(i).join("."));
  for (let end = parts.length - 1; end > 0; end--) {
    for (let i = 0; i < end; i++) {
      keys.push(parts.slice(i, end).join(".") + ".*");
    }
  }
  return keys;
}

/** true when a downloaded text can be a filter list. */
export function looksLikeList(text, previousLength = 0) {
  if (text.length < 200 || text.length > 20_000_000) return false;
  if (/^\s*</.test(text)) return false;
  if (!/^(\[Adblock|!)/.test(text)) return false;
  // A list cut in half by a bad mirror or a bad day of its authors.
  return text.length > previousLength / 2;
}

/** The conditions of `!#if`: Hune is Firefox on a desktop, without scriptlets. */
function condition(expr) {
  return expr.split("||").some((any) =>
    any.split("&&").every((term) => {
      const t = term.trim().replace(/^\(|\)$/g, "");
      const not = t.startsWith("!");
      const known = (not ? t.slice(1) : t).trim() === "env_firefox";
      return not ? !known : known;
    })
  );
}

/** The rules of a list: no comment, no line of a branch that is not ours. */
export function* rulesOf(text) {
  const stack = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("!#if ")) stack.push(condition(line.slice(5)));
    else if (line.startsWith("!#else")) stack.push(!stack.pop());
    else if (line.startsWith("!#endif")) stack.pop();
    else if (line[0] === "!" || /^\[[^\]]*\]$/.test(line)) continue;
    else if (stack.every(Boolean)) yield line;
  }
}

// ------------------------------------------------------------ network rules
/** Options Gecko's classifier applies as written. */
const OPTIONS = new Set([
  "important",
  "match-case",
  "badfilter",
  ...[
    "third-party",
    "3p",
    "first-party",
    "1p",
    "image",
    "media",
    "object",
    "other",
    "ping",
    "beacon",
    "script",
    "stylesheet",
    "css",
    "subdocument",
    "frame",
    "xmlhttprequest",
    "xhr",
    "websocket",
    "font",
  ].flatMap((o) => [o, "~" + o]),
]);

/** Splits the pattern of a network rule from its options. */
function splitOptions(rule) {
  const at = rule.lastIndexOf("$");
  if (at < 0) return [rule, []];
  const tail = rule.slice(at + 1);
  // "$" can be the end of a regular expression, or part of an address.
  if (!/^[~a-z0-9_-]+(=|,|$)/i.test(tail) || /^\/.*\/$/.test(rule)) {
    return [rule, []];
  }
  return [rule.slice(0, at), tail.split(/(?<!\\),/)];
}

/**
 * The rule for Gecko's classifier, or null when it cannot apply it as it is
 * meant. A rule that asks for a stand-in script (`redirect=`) is left out:
 * the classifier would only block, and the page waits for the stand-in.
 */
export function networkRule(rule) {
  const [pattern, options] = splitOptions(rule);
  const exception = pattern.startsWith("@@");
  const kept = [];
  let domains = false;
  for (const option of options) {
    const name = option.split("=")[0].toLowerCase();
    // Pop-up windows are not requests of the page.
    if (name === "popup" && options.length > 1) continue;
    if (name === "domain" || name === "from") {
      const value = option.slice(option.indexOf("=") + 1);
      if (!value || value.includes("/")) return null;
      domains ||= value.split("|").some((d) => !d.startsWith("~"));
      kept.push("domain=" + value);
    } else if (name === "denyallow" && option.includes("=")) kept.push(option);
    else if (OPTIONS.has(option.toLowerCase())) kept.push(option);
    else return null;
  }
  if (options.length && !kept.length) return null;
  const body = pattern.replace(/^@@/, "");
  // A rule that would block nearly everything, everywhere: a broken list.
  if (!exception && !domains && body.replace(/[|*^.]/g, "").length < 3) {
    return null;
  }
  if (/\s/.test(body)) return null;
  return pattern + (kept.length ? "$" + kept.join(",") : "");
}

/** `@@…$generichide` and its kin: [flag, hosts] or null. */
export function hidingException(rule) {
  if (!rule.startsWith("@@")) return null;
  const [pattern, options] = splitOptions(rule);
  let flag = 0;
  let hosts = [];
  for (const option of options) {
    const [name, value] = option.split("=");
    if (/^(generichide|ghide)$/.test(name)) flag |= NO_GENERIC;
    else if (/^(specifichide|shide)$/.test(name)) flag |= NO_SPECIFIC;
    else if (/^(elemhide|ehide|document|doc)$/.test(name)) {
      flag |= NO_GENERIC | NO_SPECIFIC;
    } else if (name === "domain" || name === "from") {
      hosts = value.split("|").filter((d) => d && d[0] !== "~" && d[0] !== "/");
    }
  }
  if (!flag) return null;
  // A rule for some pages of a site counts for the whole site: hiding too
  // little breaks nothing.
  const host = /^@@\|\|([a-z0-9.-]+)/i.exec(pattern)?.[1];
  if (host) hosts = [host.replace(/\.$/, ".*")];
  return hosts.length ? [flag, hosts] : null;
}

export const NO_GENERIC = 1;
export const NO_SPECIFIC = 2;

// ------------------------------------------------------------- hiding rules
/** What Gecko's CSS cannot do, and what would leave the style sheet. */
const NOT_CSS =
  /:(has-text|contains|upward|matches-|xpath|style|remove|-abp-|min-text-length|others|watch-attr|nth-ancestor|if|if-not)\b|[{}\\]|\/\*|<|@/;

/** true for a selector that only hides elements, and never the page. */
export function safeSelector(selector) {
  if (!selector || selector.length > 1000 || NOT_CSS.test(selector)) {
    return false;
  }
  if (selector.startsWith("+js") || selector.startsWith("^")) return false;
  return splitSelector(selector).every((one) => {
    let depth = 0;
    let last = 0;
    for (let i = 0; i < one.length; i++) {
      if (one[i] === "(" || one[i] === "[") depth++;
      else if (one[i] === ")" || one[i] === "]") depth--;
      else if (!depth && /[\s>+~]/.test(one[i])) last = i + 1;
    }
    const target = one.slice(last);
    return depth === 0 && !!target &&
      !/^(html|body|head|main|:root|\*)(?![\w-])/i.test(target) &&
      !/^[a-z]+$/i.test(one);
  });
}

/** A selector list cut at its own commas, not those inside brackets. */
export function splitSelector(selector) {
  const out = [];
  let depth = 0;
  let quote = "";
  let from = 0;
  for (let i = 0; i < selector.length; i++) {
    const c = selector[i];
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (c === "," && !depth) {
      out.push(selector.slice(from, i).trim());
      from = i + 1;
    }
  }
  out.push(selector.slice(from).trim());
  return out;
}

/** The class or id an element must have for a selector to match, or "". */
export function tokenOf(selector) {
  return /^[.#][\w-]+/.exec(selector)?.[0] ?? "";
}

/** [domains, exception, selector] of a hiding rule, or null. */
export function hidingRule(rule) {
  const m = /^([^/|@"'\s]*?)#(@?)#(.+)$/.exec(rule);
  if (!m) return null;
  return [m[1] ? m[1].split(",") : [], m[2] === "@", m[3].trim()];
}

// ------------------------------------------------------------ inline scripts
/** The arguments of a `+js(…)` rule: commas can be quoted or escaped. */
export function scriptArguments(text) {
  const out = [];
  let rest = text.trim();
  while (rest) {
    const quoted = /^(["'`])((?:\\.|(?!\1).)*)\1\s*(?:,\s*|$)/.exec(rest);
    const plain = quoted ?? /^()((?:\\.|[^\\,])*)(?:,\s*|$)/.exec(rest);
    if (!plain) return null;
    out.push(plain[2].trim().replaceAll("\\,", ","));
    rest = rest.slice(plain[0].length);
  }
  return out;
}

/**
 * An inline script a site uses to turn away people who block ads, as the
 * lists name it. "remove-node-text" on scripts: { has, not }, patterns its
 * text must hold and must not. "abort-current-script": { name, has }, the
 * script stops when it touches window[name]; only plain names, not the
 * browser's own objects. null for the other rules.
 */
export function scriptRule(selector) {
  const args = scriptArguments(/^\+js\((.*)\)$/.exec(selector)?.[1] ?? "");
  if (!args?.length) return null;
  const [name, first, second, ...more] = args;
  if (/^(rmnt|remove-node-text)(\.js)?$/.test(name)) {
    if (first !== "script" || !second) return null;
    if (!more.length) return { has: [second], not: [] };
    if (more.length === 2 && more[0] === "excludes") {
      return { has: [second], not: [more[1]] };
    }
    return null;
  }
  if (/^(acs|acis|abort-current(-inline)?-script)(\.js)?$/.test(name)) {
    if (more.length || !/^[\w$]+$/.test(first ?? "")) return null;
    return { name: first, has: second ? [second] : [], not: [] };
  }
  return null;
}

/** "text" or "/regular expression/flags", as a test on a script's text. */
function matcher(pattern) {
  const re = /^\/(.+)\/([a-z]*)$/.exec(pattern);
  if (!re) return (text) => text.includes(pattern);
  const compiled = new RegExp(re[1], re[2].replace(/[gy]/g, ""));
  return (text) => compiled.test(text);
}

const isHiding = (rule) => /^[^/|@"'\s]*#@?[$?%^+]*#/.test(rule);

/**
 * Compiles lists: `network`, the text for Gecko's classifier, and `tables`,
 * [name, string] pairs for pages:
 *   h0..h255  hosts: {host: {s: selectors, x: exceptions, f: flags,
 *             j: inline scripts to stop, by number}}
 *   s0..       the rules of those scripts, 32 a table: a few are shared by
 *             thousands of hosts
 *   t0..t255  classes and ids: {".ad": [selectors]}
 *   filter    which classes and ids have a rule, one bit each (base64)
 *   always    the generic selectors that start with neither
 */
export function compile(texts, extra = []) {
  const network = [];
  const hosts = new Map();
  const generic = new Set();
  const dropped = new Set();
  const at = (host) => {
    let entry = hosts.get(host);
    if (!entry) {
      hosts.set(
        host,
        entry = { s: new Set(), x: new Set(), f: 0, j: new Set() },
      );
    }
    return entry;
  };
  for (const text of texts) {
    for (const rule of rulesOf(text)) {
      if (isHiding(rule)) {
        const parsed = hidingRule(rule);
        if (!parsed) continue;
        const [domains, exception, selector] = parsed;
        const script = !exception && scriptRule(selector);
        if (!exception && !script && !safeSelector(selector)) continue;
        // ">>", a frame's ancestors, and regular expressions: not supported.
        const named = domains.map((d) => d.toLowerCase());
        const only = named.filter((d) => /^[a-z0-9.*-]+$/.test(d) && d !== "*");
        const not = named.filter((d) => /^~[a-z0-9.*-]+$/.test(d));
        if (exception) {
          if (!named.length) dropped.add(selector);
          for (const d of only) at(d).x.add(selector);
        } else if (script) {
          for (const d of only) at(d).j.add(selector);
          if (only.length) for (const d of not) at(d.slice(1)).x.add(selector);
        } else if (only.length) {
          for (const d of only) at(d).s.add(selector);
          for (const d of not) at(d.slice(1)).x.add(selector);
        } else if (named.every((d) => d === "*" || d[0] === "~")) {
          generic.add(selector);
          for (const d of not) at(d.slice(1)).x.add(selector);
        }
        continue;
      }
      const hiding = hidingException(rule);
      if (hiding) {
        for (const host of hiding[1]) at(host.toLowerCase()).f |= hiding[0];
        continue;
      }
      const kept = networkRule(rule);
      if (kept) network.push(kept);
    }
  }
  const scripts = new Map();
  const numberOf = (rule) => {
    if (!scripts.has(rule)) scripts.set(rule, scripts.size);
    return scripts.get(rule);
  };
  const hostShards = Array.from({ length: SHARDS }, () => ({}));
  for (const [host, { s, x, f, j }] of hosts) {
    const entry = {};
    const kept = [...s].filter((sel) => !dropped.has(sel));
    if (kept.length) entry.s = kept;
    if (x.size) entry.x = [...x];
    if (f) entry.f = f;
    if (j.size) entry.j = [...j].map(numberOf);
    if (kept.length || x.size || f || j.size) {
      hostShards[hash(host) % SHARDS][host] = entry;
    }
  }
  const tokenShards = Array.from({ length: SHARDS }, () => ({}));
  const bits = new Uint8Array(FILTER_BITS / 8);
  const always = [];
  let kept = 0;
  for (const selector of generic) {
    if (dropped.has(selector)) continue;
    kept++;
    // One rule can hide several things: each part has its own first token.
    for (const one of splitSelector(selector)) {
      const token = tokenOf(one);
      if (!token) {
        always.push(one);
        continue;
      }
      const h = hash(token);
      (tokenShards[h % SHARDS][token] ??= []).push(one);
      const bit = h % FILTER_BITS;
      bits[bit >> 3] |= 1 << (bit & 7);
    }
  }
  let binary = "";
  for (const b of bits) binary += String.fromCharCode(b);
  const tables = [["filter", btoa(binary)], ["always", always.join("\n")]];
  const rules = [...scripts.keys()];
  for (let i = 0; i < rules.length; i += SCRIPTS) {
    tables.push(["s" + i / SCRIPTS, JSON.stringify(rules.slice(i, i + SCRIPTS))]);
  }
  hostShards.forEach((s, i) => tables.push(["h" + i, JSON.stringify(s)]));
  tokenShards.forEach((s, i) => tables.push(["t" + i, JSON.stringify(s)]));
  return {
    network: [...new Set(network), ...extra].join("\n") + "\n",
    tables,
    counts: { network: network.length, generic: kept, hosts: hosts.size },
  };
}

// --------------------------------------------------------------- in a page
/**
 * What to hide on a page: `read(name)` gives one of compile's tables. Holds
 * no reference to the page, so the same code is tested in Deno.
 */
export class Hider {
  constructor(read) {
    this.read = read;
    this.cache = new Map();
    this.bits = null;
  }

  table(name) {
    let table = this.cache.get(name);
    if (!table) {
      const text = this.read(name);
      this.cache.set(name, table = text ? JSON.parse(text) : {});
    }
    return table;
  }

  /** The rules of a host: { selectors, except, generic, stops }. */
  forHost(host) {
    const selectors = new Set();
    const except = new Set();
    const scripts = new Set();
    let flags = 0;
    for (const key of hostKeys(host)) {
      const entry = this.table("h" + hash(key) % SHARDS)[key];
      if (!entry) continue;
      for (const s of entry.s ?? []) selectors.add(s);
      for (const x of entry.x ?? []) except.add(x);
      for (const j of entry.j ?? []) {
        scripts.add(this.table("s" + Math.floor(j / SCRIPTS))[j % SCRIPTS]);
      }
      flags |= entry.f ?? 0;
    }
    for (const x of except) selectors.delete(x);
    return {
      selectors: flags & NO_SPECIFIC ? [] : [...selectors],
      except,
      generic: !(flags & NO_GENERIC),
      stops: except.has("+js()") ? null : this.stops(scripts, except),
    };
  }

  /**
   * null when the host has none, or { empties: a test on the text of an
   * inline script, names: [name, test] pairs a script stops at }.
   */
  stops(scripts, except) {
    const tests = [];
    const names = [];
    for (const raw of scripts) {
      if (except.has(raw)) continue;
      try {
        const rule = scriptRule(raw);
        const has = rule.has.map(matcher);
        const not = rule.not.map(matcher);
        const test = (text) =>
          has.every((m) => m(text)) && !not.some((m) => m(text));
        if (rule.name) names.push([rule.name, test]);
        else tests.push(test);
      } catch {
        // A regular expression this engine does not know.
      }
    }
    if (!tests.length && !names.length) return null;
    return { empties: (text) => tests.some((t) => t(text)), names };
  }

  /** The generic rules an element with this ".class" or "#id" can match. */
  forToken(token) {
    this.bits ??= Uint8Array.from(
      atob(this.read("filter") ?? ""),
      (c) => c.charCodeAt(0),
    );
    if (!this.bits.length) return [];
    const h = hash(token);
    const bit = h % FILTER_BITS;
    if (!(this.bits[bit >> 3] & (1 << (bit & 7)))) return [];
    return this.table("t" + h % SHARDS)[token] ?? [];
  }

  always() {
    this.unkeyed ??= (this.read("always") || "").split("\n").filter(Boolean);
    return this.unkeyed;
  }
}

/** One rule per selector: one Gecko does not know drops alone. */
export const sheetOf = (selectors) =>
  selectors.map((s) => s + "{display:none!important}").join("\n");
