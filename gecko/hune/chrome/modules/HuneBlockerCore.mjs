// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko; the logic is tested by hune/blocker_test.ts
//
// Hune's blocker (#407), the part without Gecko: filter lists in, two files
// out. The network rules go to Gecko's own request classifier as text; the
// hiding rules become small lookup tables that pages read. Hune's own code,
// written from the documented syntax of the lists: no code of another
// blocker. Run by HuneBlocker.worker.mjs, tested by hune/blocker_test.ts.

/** Raised when the files' format changes: the lists are compiled again. */
export const FORMAT = 8;

const UBO = "https://ublockorigin.github.io/uAssets/filters/";
const DAY = 24 * 60 * 60 * 1000;

/**
 * The lists, downloaded by each user from their authors (never shipped with
 * Hune). `every` follows the lists' own "Expires" line; `shrinks`: made of
 * rules for a time, so that it can lose most of them in a day. `lang`: only
 * for who reads that language (HuneBlocker.sys.mjs, lists); French is the one
 * measured so far. Licences: docs/blocker.md.
 */
export const LISTS = [
  { id: "easylist", url: "https://easylist.to/easylist/easylist.txt", every: 4 * DAY },
  { id: "easyprivacy", url: "https://easylist.to/easylist/easyprivacy.txt", every: 4 * DAY },
  { id: "ublock-filters", url: UBO + "filters.min.txt", every: 4 * DAY },
  { id: "ublock-privacy", url: UBO + "privacy.min.txt", every: 4 * DAY },
  { id: "ublock-badware", url: UBO + "badware.min.txt", every: 4 * DAY },
  { id: "ublock-unbreak", url: UBO + "unbreak.min.txt", every: DAY, shrinks: true },
  { id: "ublock-quick-fixes", url: UBO + "quick-fixes.min.txt", every: DAY, shrinks: true },
  { id: "adguard-french", url: "https://filters.adtidy.org/extension/ublock/filters/16.txt", every: 5 * DAY, lang: "fr" },
];

/**
 * Hune's own rules, after the lists': the tools that ask for consent are let
 * through. Many sites load theirs through Google's tag manager, and wait for
 * its answer: without it no banner comes, and part of the page may never
 * start. The lists' authors block it with a stand-in script, which Gecko's
 * classifier cannot give. What the tag manager then asks for (Google
 * Analytics, ads) stays blocked by its own rules. Why each one is here:
 * docs/blocker.md.
 */
export const OWN = [
  "@@||googletagmanager.com/gtm.js$script",
  "@@||collector.appconsent.io/hello",
  "@@||trustcommander.net/iab-tcfapi/tcfapi.js$script",
  "@@||cdn.tagcommander.com/cmp-api/cmp.js$script",
  "@@||cdn.privacy-mgmt.com^$script,xhr,subdocument",
  "@@||tra.scds.pmdstatic.net/sourcepoint/$script,xhr,domain=cuisineaz.com|femmeactuelle.fr|harpersbazaar.fr|hbrfrance.fr",
];

/**
 * A page as many are, made up: a rule for every site that hides a part of it
 * would hide what people read (HuneBlocker.sys.mjs, hidesOrdinary).
 */
export const ORDINARY_PAGE = `<!DOCTYPE html>
<html lang="en" dir="ltr" class="js no-touch" data-theme="light"><head>
<meta charset="utf-8"><title>Dune</title><link rel="stylesheet" href="/app.css">
<style>p{margin:0}</style></head><body class="home page" id="top">
<div id="root"><div id="app" class="app"><div id="page" class="wrapper container">
<header id="header" class="header site-header" role="banner">
<a class="logo" href="/" title="Home"><img class="logo-image" src="/logo.svg" alt="Dune" width="120" height="40"></a>
<nav id="nav" class="nav navbar menu" role="navigation" aria-label="Main"><ul class="menu-list">
<li class="menu-item active"><a class="link" href="https://www.example.org/news" target="_blank" rel="noopener">News</a></li>
<li class="menu-item"><a href="/about">About</a></li></ul></nav>
<form id="search" class="search form" role="search" action="/search" method="get">
<label for="q">Search</label><input id="q" class="input" type="search" name="q" placeholder="Search">
<button class="button btn btn-primary" type="submit">Go</button></form></header>
<main id="main" class="main content" role="main" tabindex="-1"><div class="row"><section class="section col">
<article id="article" class="article post card" data-id="1"><h1 class="title headline">Wind over the dune</h1>
<p class="meta"><time class="date" datetime="2026-01-01">1 January</time> <span class="author">Ada</span></p>
<figure class="image media"><picture><img class="photo" src="/dune.jpg" alt="A dune" loading="lazy" style="width:100%"></picture>
<figcaption class="caption">A dune</figcaption></figure>
<div class="text body"><h2>First</h2><p>Sand and <em>light</em>, <strong>always</strong>.</p><blockquote>So.</blockquote>
<ul><li>One</li></ul><table class="table"><thead><tr><th>A</th></tr></thead><tbody><tr><td>B</td></tr></tbody></table>
<pre><code>x = 1</code></pre></div>
<div class="video player"><video class="video-player" src="/dune.mp4" controls></video></div>
<iframe class="embed" src="https://player.vimeo.com/video/76979871" width="640" height="360" allowfullscreen></iframe>
<div class="comments" id="comments"><div class="comment">Nice.</div></div></article></section>
<aside id="sidebar" class="sidebar"><div class="widget"><h3>More</h3><a href="/more">More</a></div></aside></div></main>
<div class="modal dialog" role="dialog" aria-modal="true"><form class="login" action="/login" method="post">
<input type="email" name="email" class="email"><input type="password" name="password"><select name="lang"><option>en</option></select>
<textarea name="message"></textarea></form></div>
<footer id="footer" class="footer" role="contentinfo"><p>2026</p><a href="/privacy">Privacy</a></footer>
</div></div></div><script src="/app.js"></script></body></html>`;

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

/**
 * The names of a site that a rule which touches its scripts may use: no
 * public suffix ("com", "co.uk"), and as an entity only the name before it
 * ("example.*", never "www.*").
 */
export function siteKeys(host, suffix) {
  if (!suffix || !host.endsWith("." + suffix)) return [host];
  const parts = host.slice(0, -suffix.length - 1).split(".");
  const names = parts.map((_, i) => parts.slice(i).join("."));
  return names.flatMap((name) => [name + "." + suffix, name + ".*"]);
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

/** The largest list Hune reads, in bytes: the real ones are under 3 MB. */
export const MAX_LIST = 10_000_000;

/**
 * true when a downloaded text can be a filter list. `previousLength` is the
 * length of the last copy that was put to use: a list cut in half, or twice
 * as long, is a bad mirror or a bad day of its authors. One that `shrinks`
 * may be cut.
 */
export function looksLikeList(text, previousLength = 0, shrinks = false) {
  if (text.length < 200 || text.length > MAX_LIST) return false;
  if (!/^(\[Adblock|!)/.test(text)) return false;
  return !previousLength ||
    (shrinks || text.length > previousLength / 2) &&
      text.length < previousLength * 2;
}

/** The body of an answer as text; an error past `max` bytes, read or not. */
export async function readText(response, max = MAX_LIST) {
  const decoder = new TextDecoder();
  const reader = response.body.getReader();
  let text = "";
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      throw new Error("too large");
    }
    text += decoder.decode(value, { stream: true });
  }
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

/** What a rule is about: its address pattern and its sites. */
const subject = (rule) => {
  const [pattern, options] = splitOptions(rule);
  return pattern.replace(/^@@/, "") + " " +
    (options.find((o) => /^(domain|from)=/.test(o)) ?? "");
};

/**
 * What a list blocks with a stand-in script marked `important`. It often lets
 * the same thing through first, for the blockers that have no stand-ins: that
 * exception alone would open the site to what the other lists block there.
 * For the list of a language only: those for everyone are left as they are.
 */
const standIns = (rules) =>
  new Set(
    rules.filter((r) =>
      !r.startsWith("@@") && /[$,]redirect=/.test(r) &&
      /[$,]important(,|$)/.test(r)
    ).map(subject),
  );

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

/** The page itself, or its main part. */
const PAGE = /^(html|body|head|main|:root|\*)(?![\w-])/i;
const ALTERNATIVES = /^:(is|where|matches|-moz-any|-webkit-any)\(/i;

/** Cuts a selector at `separator`, outside brackets; null: it is broken. */
function cut(selector, separator) {
  const out = [""];
  /** What closes the brackets open here, the last one first. */
  let open = "";
  let quote = "";
  for (const c of selector) {
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "(") open = ")" + open;
    else if (c === "[") open = "]" + open;
    else if (c === ")" || c === "]") {
      if (open[0] !== c) return null;
      open = open.slice(1);
    } else if (!open && separator.test(c)) {
      out.push("");
      continue;
    }
    out[out.length - 1] += c;
  }
  return open || quote ? null : out.map((s) => s.trim()).filter(Boolean);
}

/** The parts between combinators: "a > .b c" as ["a", ".b", "c"]. */
const compounds = (one) => cut(one, /[\s>+~]/) ?? [];
/** ".a[b]:is(c)" as [".a", "[b]", ":is(c)"]. */
const simples = (compound) =>
  (cut(compound.replace(/(?<!:)(?=[.#[:])/g, "\0"), /\0/) ?? [])
    .map((s) => s.replaceAll("\0", ""));
/** What the brackets of ":is(a, b)" hold, one by one. */
const branches = (simple) =>
  splitSelector(simple.slice(simple.indexOf("(") + 1, -1));

/** true when what this part matches can be the page itself. */
const canBePage = (compound) => {
  const all = simples(compound);
  return !all.length || PAGE.test(compound) || all.some((s) =>
    /^:root/i.test(s) ||
    ALTERNATIVES.test(s) &&
      branches(s).some((one) => canBePage(compounds(one).at(-1) ?? ""))
  ) || all.every((s) => /^:not\(/i.test(s));
};

/**
 * true when this singles something out: a class, an id, an element of the
 * site's own, an attribute other than those any page has. What an element is
 * not says nothing, nor does what it holds somewhere below.
 */
function tells(simple) {
  if (/^[.#]./.test(simple) || /^[a-z]+-/i.test(simple)) return true;
  if (simple[0] === "[") {
    const m =
      /^\[\s*([\w-]+)\s*(?:([~|^$*]?=)\s*["']?(.*?)["']?\s*(?:\s[is])?)?\]$/i
        .exec(simple);
    if (!m) return false;
    const [, name, sign = "=", value] = m;
    return value?.trim().length > 2 ||
      sign === "=" && name.includes("-") && !/^aria-/i.test(name);
  }
  if (ALTERNATIVES.test(simple)) return branches(simple).every(singlesOut);
  return /^:has\(/i.test(simple) &&
    branches(simple).every((one) => /^[>+~]/.test(one) && singlesOut(one));
}
const singlesOut = (one) =>
  compounds(one).some((compound) => simples(compound).some(tells));

/** A sign written "\[" in a class name or a quoted value, not "\7b" or "\{". */
const ESCAPED = /\\[^\w\s{}<]/g;
/** One in the name of a pseudo-class: Gecko reads ":\-moz-any(body)". */
const ESCAPED_PSEUDO = /:[\w-]*\0/;

/**
 * true for a selector that only hides elements, and never the page. One for
 * every site (`generic`) must also single out what it hides, and hold no
 * escaped sign: it is looked up by its class (tokenOf).
 */
export function safeSelector(selector, generic = false) {
  if (!selector || selector.length > 1000) return false;
  const marked = generic ? selector : selector.replace(ESCAPED, "\0");
  if (ESCAPED_PSEUDO.test(marked.replace(/"[^"]*"|'[^']*'/g, ""))) return false;
  // Elsewhere an escaped sign is a letter of the name, for all that follows.
  const plain = marked.replaceAll("\0", "x");
  if (NOT_CSS.test(plain)) return false;
  if (selector.startsWith("+js") || selector.startsWith("^")) return false;
  return splitSelector(plain).every((one) =>
    !canBePage(compounds(one).at(-1) ?? "") && !/^[a-z]+$/i.test(one) &&
    (!generic || singlesOut(one))
  );
}

/**
 * ".main:style(margin-top: 10px !important)": the room a page leaves above
 * itself for an ad. [selector, declaration], or null: of all the styles a
 * list can ask for, only these two, from 0 to 99 pixels.
 */
export function roomRule(rule) {
  const m =
    /^(.+):style\(\s*((?:margin|padding)-top)\s*:\s*(0|\d{1,2}px)\s*(?:!\s*important\s*)?;?\s*\)$/
      .exec(rule);
  return m && safeSelector(m[1]) ? [m[1], `${m[2]}:${m[3]}`] : null;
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
    const quoted = /^(["'`])((?:\\.|(?!\1)[^\\])*)\1\s*(?:,\s*|$)/.exec(rest);
    const plain = quoted ?? /^()((?:\\.|[^\\,])*)(?:,\s*|$)/.exec(rest);
    if (!plain) return null;
    out.push(plain[2].trim().replaceAll("\\,", ","));
    rest = rest.slice(plain[0].length);
  }
  return out;
}

/** The longest pattern of a script rule, and the longest script it reads. */
const MAX_PATTERN = 500;
const MAX_SCRIPT = 1_000_000;
/** The same for a pattern that can look ahead over the whole script. */
const MAX_SCRIPT_WIDE = 100_000;
/** "|" inside brackets: each can double the ways to read a text. */
const MAX_CHOICES = 4;

/**
 * How far a list's regular expression looks for the end of a match, from
 * each place it can start at: 0 for a few letters, 1 for one ".*". null for
 * those that could keep a page busy: a repeated group that is not always read
 * the same way, a reference to one, many choices ("(a|b)", "a?"), several
 * parts of free length, or one that can start anywhere. Spaces between two
 * letters ("a\s*b") are no such part: they end in one place only.
 */
export function patternReach(source) {
  if (source.length > MAX_PATTERN) return null;
  // One letter for each escape and character class: "\x01" for spaces, "." for
  // what is wide, "\x02" for what can be a space or nothing, "x" for a letter.
  const plain = source
    .replace(/\\(x[0-9a-f]{2}|u[0-9a-f]{4}|[^])/gi, (_, e) =>
      /[1-9k]/.test(e[0])
        ? "\\"
        : e === "s"
        ? "\x01"
        : /[wWSD]/.test(e)
        ? "."
        : /[bBtnrfv0cxupP\s]/.test(e[0])
        ? "\x02"
        : "x")
    .replace(/\[[^\]]*\]/g, ".")
    // "(?:", "(?=", "(?<name>": the head of a group is no letter.
    .replace(/\(\?(?:[a-z-]*:|<?[=!]|<[^>]*>)/g, "(")
    .replace(
      /(?<=[^\s\x01\x02.?*+{}|()^$])\x01[*+]\??(?=[^\s\x01\x02.?*+{|()^$](?![?*{]))/g,
      "x",
    );
  const repeats = plain.includes("){");
  if (/\\|\)([*+]|\{(?!\d\}))/.test(plain)) return null;
  const optional = plain.match(/(?<![(*+}?])\?/g)?.length ?? 0;
  if (optional > (repeats ? 0 : 3)) return null;
  let depth = 0;
  let choices = 0;
  for (const c of plain) {
    if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (c === "|" && depth) choices++;
  }
  if (choices > (repeats ? 0 : MAX_CHOICES)) return null;
  const free = plain.match(/[*+]|\{\d+,\d*\}|\{\d{3,}\}/g) ?? [];
  if (free.length > (repeats ? 0 : 1)) return null;
  if (!free.length || /^\{\d{1,2}(,\d{1,2})?\}$/.test(free[0])) return 0;
  // It starts at a word of its own, not at every letter of the script.
  const before = plain.slice(0, plain.indexOf(free[0]) - 1);
  return /[^\x01.?*+{}|()^$]{3}/.test(before.split("|").at(-1)) ? 1 : null;
}

/**
 * An inline script a site uses to turn away people who block ads, as the
 * lists name it. "remove-node-text" on scripts: { has, not }, patterns its
 * text must hold and must not. "abort-current-script": { name, has }, the
 * script stops when it touches window[name]; only plain names, not the
 * browser's own objects. null for the other rules, and for a pattern that
 * could keep a page busy (patternReach).
 */
export function scriptRule(selector) {
  const args = scriptArguments(/^\+js\((.*)\)$/.exec(selector)?.[1] ?? "");
  if (!args?.length || args.slice(1).some((a) => !matcher(a))) return null;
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

/**
 * "text" or "/regular expression/flags", as { test, max }: a test on a
 * script's text, and the longest text it may read. null when it is refused.
 */
function matcher(pattern) {
  const re = /^\/(.+)\/([a-z]*)$/.exec(pattern);
  if (!re) {
    return pattern.length > MAX_PATTERN
      ? null
      : { max: MAX_SCRIPT, test: (text) => text.includes(pattern) };
  }
  const reach = patternReach(re[1]);
  if (reach === null) return null;
  try {
    const compiled = new RegExp(re[1], re[2].replace(/[gy]/g, ""));
    return {
      max: reach ? MAX_SCRIPT_WIDE : MAX_SCRIPT,
      test: (text) => compiled.test(text),
    };
  } catch {
    return null; // Not one this engine knows.
  }
}

const isHiding = (rule) => /^[^/|@"'\s]*#@?[$?%^+]*#/.test(rule);

/**
 * Compiles lists (`langs`: the language of each, for those that have one):
 * `network`, the text for Gecko's classifier, `everywhere`,
 * the selectors used on every site, and `tables`, [name, string] pairs for
 * pages:
 *   h0..h255  hosts: {host: {s: selectors, x: exceptions, f: flags,
 *             j: inline scripts to stop, by number}}
 *   s0..       the rules of those scripts, 32 a table: a few are shared by
 *             thousands of hosts
 *   t0..t255  classes and ids: {".ad": [selectors]}
 *   filter    which classes and ids have a rule, one bit each (base64)
 *   always    the generic selectors that start with neither
 */
export function compile(texts, langs = []) {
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
  for (const [i, text] of texts.entries()) {
    const rules = [...rulesOf(text)];
    const replaced = langs[i] ? standIns(rules) : new Set();
    for (const rule of rules) {
      if (isHiding(rule)) {
        const parsed = hidingRule(rule);
        if (!parsed) continue;
        const [domains, exception, selector] = parsed;
        const script = !exception && scriptRule(selector);
        // ">>", a frame's ancestors, and regular expressions: not supported.
        const named = domains.map((d) => d.toLowerCase());
        const only = named.filter((d) => /^[a-z0-9.*-]+$/.test(d) && d !== "*");
        const not = named.filter((d) => /^~[a-z0-9.*-]+$/.test(d));
        if (
          !exception && !script && !safeSelector(selector, !only.length) &&
          !(only.length && roomRule(selector))
        ) continue;
        if (exception) {
          if (!named.length) dropped.add(selector);
          for (const d of only) at(d).x.add(selector);
        } else if (script) {
          // A site, never a whole "com".
          for (const d of only) if (d.includes(".")) at(d).j.add(selector);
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
      if (rule.startsWith("@@") && replaced.has(subject(rule))) continue;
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
  const everywhere = [];
  for (const selector of generic) {
    if (dropped.has(selector)) continue;
    everywhere.push(selector);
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
    network: [...new Set([...network, ...OWN])].join("\n") + "\n",
    tables,
    everywhere,
    counts: {
      network: network.length,
      generic: everywhere.length,
      hosts: hosts.size,
    },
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

  /**
   * The rules of a host: { selectors, except, generic, stops }. `suffix` is
   * its public suffix: scripts are stopped for a site, not for a whole "com".
   */
  forHost(host, suffix) {
    const selectors = new Set();
    const except = new Set();
    const scripts = new Set();
    let flags = 0;
    const site = siteKeys(host, suffix);
    for (const key of hostKeys(host)) {
      const entry = this.table("h" + hash(key) % SHARDS)[key];
      if (!entry) continue;
      for (const s of entry.s ?? []) selectors.add(s);
      for (const x of entry.x ?? []) except.add(x);
      for (const j of site.includes(key) ? entry.j ?? [] : []) {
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
      const rule = scriptRule(raw);
      // Tables made by a Hune that took it.
      if (!rule) continue;
      const has = rule.has.map(matcher);
      const not = rule.not.map(matcher);
      const max = Math.min(MAX_SCRIPT, ...[...has, ...not].map((m) => m.max));
      const test = (text) =>
        text.length <= max && has.every((m) => m.test(text)) &&
        !not.some((m) => m.test(text));
      if (rule.name) names.push([rule.name, test]);
      else tests.push(test);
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
  selectors.map((s) => {
    const [selector, style] = roomRule(s) ?? [s, "display:none"];
    return `${selector}{${style}!important}`;
  }).join("\n");
