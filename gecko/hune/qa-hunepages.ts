// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts, phase P6 of the v0.9 plan: checks `pages-glow`
// (CA-60) and `neterror` (CA-61).

import {
  blankEvidence,
  type Finding,
  finding,
  openTab,
  poll,
  quit,
  sleep,
  start,
} from "./qa-core.ts";

/** Hune's own pages that must carry no glow, as the address bar opens them. */
const PAGES = [
  "about:settings",
  "about:addons",
  "about:history",
  "about:bookmarks",
  "about:downloads",
  "about:logins",
  "about:usage",
];

/**
 * Content script: "" when no background of the page's frame (root, body,
 * the top-level blocks and their pseudo-elements) is a radial gradient (a
 * glow or stars), else the elements that have one.
 */
export const GLOW_SCAN = `
  const bad = [];
  const els = [document.documentElement, document.body,
    ...document.querySelectorAll("body > *, main, main > *")].filter(Boolean);
  for (const el of els) {
    for (const pseudo of [null, "::before", "::after"]) {
      const bg = getComputedStyle(el, pseudo).backgroundImage;
      if (/radial-gradient/.test(bg)) {
        bad.push(el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (pseudo ?? ""));
      }
    }
  }
  return bad.join(", ");
`;

/** CA-60: no space glow or stars behind Hune's pages, day and night. */
export async function checkPagesGlow(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  for (const theme of ["day", "night"]) {
    const s = await start(bin, {
      prefs: {
        "hune.theme.mode": theme,
        "browser.aboutwelcome.enabled": false,
        "hune.onboarding.done": true,
      },
    });
    const rows: Record<string, string> = {};
    try {
      for (const url of PAGES) {
        await openTab(s.m, url);
        await poll(
          () =>
            s.m.executeScript(
              "return document.readyState === 'complete' && (document.body ?? document.documentElement).childElementCount > 0;",
            ),
          Boolean,
          20,
        );
        await sleep(500);
        const bad = String(await s.m.executeScript(GLOW_SCAN));
        rows[url] = bad;
        if (bad) {
          f.push(finding(
            "pages-glow",
            `${url} (${theme}) paints a gradient behind the page`,
            bad,
            "visible bug",
            "hune/chrome/pages/base.css",
          ));
        }
      }
    } finally {
      d[theme] = rows;
      await quit(s);
    }
  }
}

/** A port nothing listens on. */
function freePort(): number {
  const l = Deno.listen({ hostname: "127.0.0.1", port: 0 });
  const port = (l.addr as Deno.NetAddr).port;
  l.close();
  return port;
}

/** The retry button of the error page (the newer page keeps it in a card's shadow root). */
const RETRY_BUTTON =
  "#neterrorTryAgainButton, #tryAgainButton, .try-again, button.primary, moz-button[type=primary]";

/** Content script: "" when the error page wears Hune's design, else why not. */
export const NETERROR_LOOK = `
  const BUTTON = ${JSON.stringify(RETRY_BUTTON)};
  const card = document.querySelector("net-error-card");
  const deep = (sel) => document.querySelector(sel) ?? card?.shadowRoot?.querySelector(sel);
  const shape = () => "body." + document.body.className + " display " +
    getComputedStyle(document.body).display + "; ids " +
    [...document.querySelectorAll("[id]")].map((e) => e.id).slice(0, 20).join(",") +
    "; card " + (card ? (card.shadowRoot ? card.shadowRoot.innerHTML.slice(0, 300) : "light") : "none");
  const box = document.getElementById("errorPageContainer") ??
    deep(".felt-privacy-container, .neterror > .container");
  if (!box) return "no error container; " + shape();
  const cs = getComputedStyle(box);
  if (cs.backgroundImage !== "none") return "the illustration is still drawn: " + cs.backgroundImage;
  const art = deep(".img-container");
  if (art && getComputedStyle(art).display !== "none") return "the illustration is still shown; " + shape();
  const mark = getComputedStyle(box, "::before");
  // The gust line (a mask), or one of Hune's error icons (a background:
  // offline, security, crashed; theme-errors reads which one).
  const drawn = mark.maskImage !== "none" ||
    mark.backgroundImage.includes("chrome://hune/content/errors/");
  if (mark.content === "none" || !drawn) return "Hune's mark is missing; " + shape();
  const retry = deep(BUTTON);
  if (!retry) return "no retry button; buttons " + [...(card?.shadowRoot ?? document).querySelectorAll("button, moz-button, a")].map((b) => b.localName + "#" + b.id + "." + b.className + "[" + (b.getAttribute("type") ?? "") + "]").join(" ") + "; " + shape();
  const r = retry.getBoundingClientRect();
  if (!r.width || !r.height) return "the retry button has no size";
  return "";
`;

/**
 * CA-61: a refused connection shows Hune's error page, and its retry button
 * reloads the address (the server comes up between the first try and the
 * click).
 */
export async function checkNetError(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const port = freePort();
  const url = `http://127.0.0.1:${port}/`;
  for (const theme of ["day", "night"]) {
    const prefs = {
      "hune.theme.mode": theme,
      "browser.aboutwelcome.enabled": false,
      "hune.onboarding.done": true,
    };
    let s = await start(bin, { prefs });
    let server: Deno.HttpServer | undefined;
    try {
      const errorPage = async () => {
        await openTab(s.m, url);
        return await poll(
          // On an error page location.href is still the failed address.
          () => s.m.executeScript("return document.documentURI;"),
          (h) => String(h).startsWith("about:neterror"),
          45,
        );
      };
      let shown = await errorPage();
      if (!String(shown).startsWith("about:neterror")) {
        // Issue #49: a session whose first web page never gets a content
        // process stays on about:blank, day or night. The evidence is kept
        // and a new session tries again, as the pages check does; a page
        // that stays blank there too is a finding.
        d[`${theme}-restart`] = await blankEvidence(s.m, 0);
        await quit(s);
        s = await start(bin, { prefs });
        shown = await errorPage();
      }
      d[`${theme}-page`] = shown;
      if (!String(shown).startsWith("about:neterror")) {
        d[`${theme}-blank`] = await blankEvidence(s.m, 0);
        f.push(finding(
          "neterror",
          `${theme}: a refused port does not show the error page`,
          String(shown),
          "visible bug",
        ));
        continue;
      }
      const look = String(
        await poll(
          () => s.m.executeScript(NETERROR_LOOK),
          (v) => v === "",
          10,
        ),
      );
      d[`${theme}-look`] = look;
      if (look) {
        f.push(finding(
          "neterror",
          `${theme}: the error page is not Hune's`,
          look,
          "visible bug",
          "hune/chrome/theme/pages.css",
        ));
      }
      server = Deno.serve(
        { hostname: "127.0.0.1", port, onListen: () => {} },
        () =>
          new Response("<title>back</title><p>up</p>", {
            headers: { "content-type": "text/html" },
          }),
      );
      await s.m.executeScript(
        `const sel = ${JSON.stringify(RETRY_BUTTON)};
         (document.querySelector(sel) ??
           document.querySelector("net-error-card")?.shadowRoot?.querySelector(sel)).click();`,
      );
      const after = await poll(
        () => s.m.executeScript("return location.href;"),
        (h) => String(h) === url,
        20,
      );
      d[`${theme}-after-retry`] = after;
      if (String(after) !== url) {
        f.push(finding(
          "neterror",
          `${theme}: retry does not reload the address`,
          String(after),
          "visible bug",
        ));
      }
    } finally {
      await server?.shutdown();
      await quit(s);
    }
  }
}
