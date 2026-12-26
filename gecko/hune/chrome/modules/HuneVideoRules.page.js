// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: runs in the page itself; tested by hune/video_rules_test.ts and hune/qa-blocker-video.ts
//
// Takes the ads out of what YouTube's page receives (#407): the rules of
// HuneVideoRules.mjs, applied in the page before its own scripts. Fixed
// code: a rule is data, never run. It takes the names of ads out of what the
// page reads, nothing else: it touches no request, keeps nothing, sends
// nothing. A copy the page reads again with JSON.parse is cleaned like any
// other, even one it is about to send. Anything unexpected leaves the answer
// as it came.
(function (rules) {
  "use strict";
  const { apply, defineProperty, getOwnPropertyDescriptor } = Reflect;
  const { isArray } = Array;
  const parse = JSON.parse;
  const { stringify } = JSON;
  /** Player answers hold the names to take out near their top. */
  const KEY_DEPTH = 4;

  /** Takes one path out of a value; true when something went. */
  function takePath(value, steps, at) {
    if (value === null || typeof value !== "object") return false;
    const step = steps[at];
    const last = at === steps.length - 1;
    if (step === "[-]") {
      if (!isArray(value)) return false;
      let gone = false;
      for (let i = value.length - 1; i >= 0; i--) {
        if (!holds(value[i], steps, at + 1)) continue;
        value.splice(i, 1);
        gone = true;
      }
      return gone;
    }
    if (step === "[]") {
      if (!isArray(value)) return false;
      let gone = false;
      for (let i = 0; i < value.length; i++) {
        if (takePath(value[i], steps, at + 1)) gone = true;
      }
      return gone;
    }
    if (!Object.hasOwn(value, step)) return false;
    return last ? delete value[step] : takePath(value[step], steps, at + 1);
  }

  /** true when the value at this path is a yes: "isAd: false" is no ad. */
  function holds(value, steps, at) {
    if (at === steps.length) return !!value && value !== "false";
    if (value === null || typeof value !== "object") return false;
    const step = steps[at];
    return Object.hasOwn(value, step) && holds(value[step], steps, at + 1);
  }

  /** Takes a name out wherever it is, near the top. */
  function takeKey(value, key, depth) {
    if (value === null || typeof value !== "object") return false;
    let gone = !isArray(value) && Object.hasOwn(value, key) &&
      delete value[key];
    if (!depth) return gone;
    for (const k in value) {
      if (takeKey(value[k], key, depth - 1)) gone = true;
    }
    return gone;
  }

  /** Applies rules to a value the page is about to get. Never throws. */
  function clean(value, list) {
    let gone = false;
    for (const rule of list) {
      try {
        if (rule.key && takeKey(value, rule.key, KEY_DEPTH)) gone = true;
        for (const steps of rule.take ?? []) {
          if (takePath(value, steps, 0)) gone = true;
        }
      } catch {
        // A value the page has locked (Object.freeze): left as it is.
      }
    }
    return gone;
  }

  const of = (on) => rules.filter((rule) => rule.on === on);
  for (const rule of rules) {
    if (!rule.url) continue;
    const re = rule.url.re && new RegExp(rule.url.re);
    // The end of a very long address is not looked at.
    rule.fits = re
      ? (url) => re.test(url.slice(0, 1000))
      : (url) => url.includes(rule.url.text);
  }

  // What the page writes in its own HTML: "var ytInitialPlayerResponse = …".
  const names = Map.groupBy(of("name"), (rule) => rule.name);
  for (const [name, list] of names) {
    // Never one of the browser's own names.
    if (name in globalThis) continue;
    let value;
    defineProperty(globalThis, name, {
      configurable: true,
      enumerable: true,
      get: () => value,
      set(v) {
        clean(v, list);
        value = v;
      },
    });
  }

  const onParse = of("parse");
  if (onParse.length) {
    JSON.parse = new Proxy(parse, {
      apply(target, self, args) {
        const value = apply(target, self, args);
        if (value !== null && typeof value === "object") clean(value, onParse);
        return value;
      },
    });
  }

  /** The text of an answer without its ads, or null when nothing changes. */
  function cleanText(text, list) {
    try {
      const value = parse(text);
      return clean(value, list) ? stringify(value) : null;
    } catch {
      return null;
    }
  }

  const onFetch = of("fetch");
  if (onFetch.length) {
    const { clone, text } = Response.prototype;
    /** Gives a made answer, and its copies, what the real one says of itself. */
    const dress = (made, { url, type, redirected }) => {
      const copy = () =>
        dress(apply(clone, made, []), { url, type, redirected });
      for (
        const [k, v] of Object.entries({ url, type, redirected, clone: copy })
      ) defineProperty(made, k, { value: v });
      return made;
    };
    const asked = getOwnPropertyDescriptor(Request.prototype, "url").get;
    globalThis.fetch = new Proxy(globalThis.fetch, {
      apply(target, self, args) {
        const answer = apply(target, self, args);
        let list = [];
        try {
          const what = args[0];
          const url = what instanceof Request
            ? apply(asked, what, [])
            : `${what}`;
          list = onFetch.filter((rule) => rule.fits(url));
        } catch {
          // Not an address: the browser's own error goes to the page.
        }
        if (!list.length) return answer;
        return answer.then(async (response) => {
          try {
            if (!response.ok) return response;
            const cleaned = cleanText(
              await apply(text, apply(clone, response, []), []),
              list,
            );
            if (cleaned === null) return response;
            const { status, statusText, headers } = response;
            return dress(
              new Response(cleaned, { status, statusText, headers }),
              response,
            );
          } catch {
            return response;
          }
        });
      },
    });
  }

  const onXhr = of("xhr");
  if (onXhr.length) {
    const proto = XMLHttpRequest.prototype;
    const lists = new WeakMap();
    const done = new WeakMap();
    const get = (name) => getOwnPropertyDescriptor(proto, name).get;
    const readyState = get("readyState");
    const responseType = get("responseType");
    proto.open = new Proxy(proto.open, {
      apply(target, self, args) {
        try {
          const url = `${args[1]}`;
          const list = onXhr.filter((rule) => rule.fits(url));
          done.delete(self);
          if (list.length) lists.set(self, list);
          else lists.delete(self);
        } catch {
          // The browser's own error goes to the page.
        }
        return apply(target, self, args);
      },
    });
    for (const name of ["response", "responseText"]) {
      const own = getOwnPropertyDescriptor(proto, name);
      defineProperty(proto, name, {
        ...own,
        get: new Proxy(own.get, {
          apply(target, self, args) {
            const value = apply(target, self, args);
            const list = lists.get(self);
            if (!list || !value || apply(readyState, self, []) !== 4) {
              return value;
            }
            const type = apply(responseType, self, []);
            if (type === "json") {
              // The same object at each reading: taken out once.
              clean(value, list);
              return value;
            }
            if (typeof value !== "string") return value;
            if (!done.has(self)) {
              done.set(self, cleanText(value, list) ?? value);
            }
            return done.get(self);
          },
        }),
      });
    }
  }
});
