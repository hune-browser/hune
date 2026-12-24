// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: page translation in sight (#101).
//   translate-offer  on a page in another language the translator's panel
//                    opens by itself, with "Always translate" and "Never
//                    translate" in its menu; a translate button sits beside
//                    the domain in the site tools panel, which does not grow,
//                    and opens it. Neither on a page in the user's language.
//                    Settings has the offer's switch (on) and the languages
//                    translated automatically, each removable. However it is
//                    opened (by itself, the main menu, the site tools panel)
//                    the panel is at the window's top right and the menu it
//                    came from closes. Day, night, address in the sidebar,
//                    compact mode; shots on the CI runner.
//
// Marionette empties Remote Settings, so the list of language models is a
// fake one; the offer itself (language detected, popup) is the engine's.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import {
  type Finding,
  finding,
  openTab,
  OUT,
  poll,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";
import { serve } from "./qa-onboarding.ts";
import { activate, screenPng } from "./qa-rc14.ts";
import { TRANSLATIONS_AS_SHIPPED } from "./qa-rc6pages.ts";
import { realPointer } from "./qa-sidebar.ts";

type M = Session["m"];

const FILE = "browser-features/chrome/common/hune-tools/index.ts";
const ALWAYS = "browser.translations.alwaysTranslateLanguages";

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "intl.locale.requested": "en-US",
};

const FRENCH = "Le navigateur affiche la page que vous avez demandée, avec " +
  "ses titres, ses paragraphes et ses images. La traduction reste sur votre " +
  "ordinateur et rien n'est envoyé ailleurs. Vous pouvez lire tranquillement. ";
const ENGLISH = "The browser shows the page you asked for, with its titles, " +
  "its paragraphs and its pictures. Nothing is sent anywhere else and you " +
  "can read it quietly at your own pace. ";

async function chrome<T>(m: M, script: string, args: unknown[] = []) {
  await m.setContext("chrome");
  return await m.executeScript(script, args) as T;
}

const MOCK = `
  const { TranslationsParent } = ChromeUtils.importESModule(
    "resource://gre/actors/TranslationsParent.sys.mjs",
  );
  const records = [];
  for (const [from, to] of [["fr", "en"], ["en", "fr"]]) {
    for (const fileType of ["model", "vocab"]) {
      records.push({ id: from + to + fileType, name: fileType + "." + from + to,
        sourceLanguage: from, targetLanguage: to, fileType, version: "3.0" });
    }
  }
  const client = (list) => ({ get: async () => list, on() {}, off() {} });
  TranslationsParent.clearCache();
  TranslationsParent.applyTestingMocks({
    translationModelsRemoteClient: client(records),
    translationsWasmRemoteClient: client([]),
  });
  TranslationsParent.testAutomaticPopup = true;
  return Services.prefs.getBoolPref("browser.translations.automaticallyPopup", false);`;

const OFFER = `
  const panel = document.getElementById("full-page-translations-panel");
  const button = document.getElementById("translations-button");
  const gear = [...document.querySelectorAll("menuitem:not([hidden])")].map((i) => i.className);
  const at = panel?.state === "open" ? panel.getOuterScreenRect() : null;
  const menuButton = document.getElementById("PanelUI-menu-button")
    ?.getBoundingClientRect();
  return {
    switches: [...document.querySelectorAll(".hune-translate-choice")]
      .filter((e) => e.getBoundingClientRect().height > 0)
      .map((e) => ({ label: e.textContent, on: e.getAttribute("aria-checked") === "true" })),
    button: menuButton && {
      right: innerWidth - menuButton.right,
      bottom: menuButton.bottom,
    },
    open: panel?.state === "open",
    gap: at && {
      right: mozInnerScreenX + innerWidth - (at.x + at.width),
      top: at.y - mozInnerScreenY,
    },
    menu: document.getElementById("appMenu-popup")?.state ?? "closed",
    tools: document.getElementById("hune-site-tools-panel")?.state ?? "closed",
    anchor: panel?.anchorNode?.id ?? null,
    offered: !!button && !button.hidden,
    width: button?.getBoundingClientRect().width ?? null,
    always: gear.some((c) => c.includes("always-translate-language-menuitem")),
    never: gear.some((c) => c.includes("never-translate-language-menuitem")),
    field: document.getElementById("urlbar").getBoundingClientRect().toJSON(),
    box: panel?.getBoundingClientRect().toJSON() ?? null,
    win: { x: screenX, y: screenY, w: outerWidth, h: outerHeight, dpr: devicePixelRatio },
  };`;

const TOOLS = `
  return (async () => {
    const p = document.getElementById("hune-site-tools-panel");
    const b = document.getElementById("hune-site-tools-button");
    b.dispatchEvent(new MouseEvent("mousedown", { button: 0, bubbles: true, cancelable: true }));
    for (let i = 0; i < 40 && p.state !== "open"; i++) await new Promise((r) => setTimeout(r, 150));
    await new Promise((r) => setTimeout(r, 500));
    const t = p.querySelector(".hune-tools-translate");
    const box = (e) => e.getBoundingClientRect().toJSON();
    return {
      state: p.state,
      shown: !!t && box(t).width > 0,
      foot: box(p.querySelector(".hune-tools-foot")),
      host: box(p.querySelector(".hune-tools-host")),
      button: t ? box(t) : null,
      zoom: box(p.querySelector(".hune-tools-zoom")),
      panel: box(p.querySelector(".hune-tools-body")),
    };
  })();`;

const FROM_MENU = `
  return (async () => {
    PanelUI.show();
    const menu = document.getElementById("appMenu-popup");
    for (let i = 0; i < 40 && menu.state !== "open"; i++) await new Promise((r) => setTimeout(r, 150));
    await new Promise((r) => setTimeout(r, 400));
    document.getElementById("hune-appmenu-translate").click();
    return true;
  })();`;

/**
 * Under the main menu button when it is in sight; in the window's top right
 * corner when it is not (compact mode).
 */
export function atTopRight(
  o: Pick<Offer, "gap" | "button">,
  compact: boolean,
): boolean {
  const { gap, button } = o;
  if (!gap || gap.top > 64 || gap.top < -8) return false;
  if (compact) return gap.right > -8 && gap.right <= 48;
  return !!button && Math.abs(gap.right - button.right) <= 24 &&
    gap.top >= button.bottom - 12;
}

const HIDE = `
  for (const id of ["full-page-translations-panel", "hune-site-tools-panel"]) {
    const p = document.getElementById(id);
    if (p && p.state !== "closed") p.hidePopup();
  }
  return true;`;

type Box = { x: number; width: number; height: number; right: number };
type Offer = {
  open: boolean;
  switches: { label: string; on: boolean }[];
  button: { right: number; bottom: number } | null;
  gap: { right: number; top: number } | null;
  menu: string;
  tools: string;
  anchor: string | null;
  offered: boolean;
  width: number | null;
  always: boolean;
  never: boolean;
  win: { x: number; y: number; w: number; h: number; dpr: number };
};
type Tools = {
  state: string;
  shown: boolean;
  foot: Box;
  host: Box;
  button: Box | null;
  zoom: Box;
  panel: Box;
};

async function shot(win: Offer["win"], name: string): Promise<string> {
  try {
    const k = win.dpr;
    const file = await screenPng(
      Math.round(Math.max(0, win.x) * k),
      Math.round(Math.max(0, win.y) * k),
      Math.round(win.w * k),
      Math.round(win.h * k),
    );
    const to = path.join(OUT, "shots", `translate-offer-${name}.png`);
    await Deno.rename(file, to);
    return path.basename(to);
  } catch (e) {
    return `no shot: ${e instanceof Error ? e.message : e}`;
  }
}

export async function checkTranslateOffer(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "translate-offer",
        what,
        JSON.stringify(got).slice(0, 3000),
        "visible bug",
        FILE,
      ),
    );
  const real = realPointer() === null;
  d.real = real;
  const page = (lang: string, text: string) =>
    serve(() =>
      new Response(
        `<!doctype html><html lang="${lang}"><meta charset="utf-8"><title>${lang}</title>` +
          `<body style="font:18px sans-serif;padding:40px;max-width:700px">` +
          `<p>${text}</p>`.repeat(8),
        { headers: { "content-type": "text/html; charset=utf-8" } },
      )
    );
  const french = page("fr", FRENCH);
  const english = page("en", ENGLISH);
  // One offer per host and session: the English page has a host of its own.
  const englishUrl = english.origin.replace("127.0.0.1", "localhost");
  const variants: [string, Record<string, string | number | boolean>][] = [
    ["day", { "hune.theme.mode": "day" }],
    ["night", { "hune.theme.mode": "night" }],
    ["sidebar", {
      "hune.theme.mode": "day",
      "hune.urlbar.position": "sidebar",
    }],
    ["compact", {
      "hune.theme.mode": "night",
      "hune.compact.enabled": true,
      // The top bar hides too, the menu button with it.
      "hune.compact.mode": "full",
    }],
  ];
  try {
    for (const [tag, prefs] of variants) {
      const s = await start(bin, {
        headed: real,
        prefs: { ...QUIET, ...prefs },
      });
      const { m } = s;
      try {
        await m.setContext("chrome");
        await sleep(3000);
        await chrome(m, TRANSLATIONS_AS_SHIPPED);
        const popup = await chrome<boolean>(m, MOCK);
        if (!popup) {
          bad(`${tag}: the translator does not offer by itself`, popup);
        }
        // Whole on the runner's 1024 x 768 screen (and a headless one).
        await chrome(
          m,
          "window.moveTo(0, 0); window.resizeTo(1000, 680); return true;",
        );
        if (real) await activate();

        const from = async (what: string) => {
          const opened = await poll(
            () => chrome<Offer>(m, OFFER),
            (v) => v.open && v.menu === "closed" && v.tools === "closed",
            10,
          );
          await sleep(800);
          const still = await chrome<Offer>(m, OFFER);
          d[`${tag} from ${what}`] = still;
          if (!opened.open || !still.open) {
            bad(`${tag}: the ${what} does not open the translation`, still);
          } else if (!atTopRight(still, tag === "compact")) {
            bad(`${tag}: the panel is not at the top right (${what})`, still);
          }
          if (still.menu !== "closed" || still.tools !== "closed") {
            bad(`${tag}: the ${what} stays open behind the translation`, still);
          }
          if (real) {
            d[`${tag} ${what} shot`] = await shot(
              still.win,
              `${tag}-from-${what.replace(" ", "-")}`,
            );
          }
        };

        await openTab(m, `${french.origin}/`);
        const offer = await poll(
          () => chrome<Offer>(m, OFFER),
          (v) => v.open,
          15,
        );
        d[`${tag} offer`] = offer;
        if (!offer.open) {
          bad(
            `${tag}: no translation panel on a page in another language`,
            offer,
          );
        } else {
          if (!atTopRight(offer, tag === "compact")) {
            bad(`${tag}: the panel is not at the top right (by itself)`, offer);
          }
          if (!offer.always || !offer.never) {
            bad(`${tag}: the panel's menu lacks always or never`, offer);
          }
        }
        if (offer.width) {
          bad(`${tag}: the translate button takes room in the field`, offer);
        }
        if (real) d[`${tag} shot`] = await shot(offer.win, `${tag}-popup`);
        await chrome(m, HIDE);
        await sleep(500);

        await chrome(m, FROM_MENU);
        await from("main menu");
        await chrome(m, HIDE);
        await sleep(500);

        const fr = await chrome<Tools>(m, TOOLS);
        d[`${tag} tools`] = fr;
        if (!fr.shown || !fr.button) {
          bad(`${tag}: no translate button beside the domain`, fr);
        } else if (
          fr.button.x < fr.host.right - 8 || fr.button.right > fr.zoom.x + 1
        ) {
          bad(
            `${tag}: the translate button is not between domain and zoom`,
            fr,
          );
        }
        if (real) {
          d[`${tag} tools shot`] = await shot(offer.win, `${tag}-tools`);
        }
        if (fr.shown) {
          await chrome(
            m,
            `document.querySelector("#hune-site-tools-panel .hune-tools-translate").click(); return true;`,
          );
          await from("site tools");
          const two = await chrome<Offer>(m, OFFER);
          d[`${tag} switches`] = two.switches;
          if (
            two.switches.length !== 2 || two.switches.some((w) => w.on) ||
            !two.switches.every((w) => w.label.includes("French"))
          ) {
            bad(`${tag}: no always and never switches in the panel`, two);
          } else {
            const never = await chrome<string>(
              m,
              `return (async () => { document.querySelectorAll(".hune-translate-choice")[1].click();
               const pref = "browser.translations.neverTranslateLanguages";
               await new Promise((r) => setTimeout(r, 800));
               const value = Services.prefs.getStringPref(pref, "");
               Services.prefs.clearUserPref(pref);
               return value; })();`,
            );
            if (never !== "fr") {
              bad(`${tag}: the never switch does nothing`, never);
            }
          }
        }
        await chrome(m, HIDE);
        await sleep(500);

        await openTab(m, `${englishUrl}/`);
        await sleep(4000);
        const own = await chrome<Offer>(m, OFFER);
        if (own.open || own.offered) {
          bad(`${tag}: translation offered on a page in English`, own);
        }
        const en = await chrome<Tools>(m, TOOLS);
        d[`${tag} tools en`] = en;
        if (real) {
          d[`${tag} own shot`] = await shot(own.win, `${tag}-tools-own`);
        }
        if (en.shown) {
          bad(`${tag}: translate button on a page in English`, en);
        }
        if (fr.foot.height !== en.foot.height) {
          bad(`${tag}: the panel's foot grows with the button`, [fr, en]);
        }
        await chrome(m, HIDE);

        if (tag === "day" || tag === "night") await settings(m, tag, offer.win);
      } finally {
        await quit(s);
      }
    }
  } finally {
    await french.close();
    await english.close();
  }

  async function settings(m: M, tag: string, win: Offer["win"]) {
    await chrome(
      m,
      `Services.prefs.setStringPref(arguments[0], "fr,de");
       gBrowser.selectedTab = gBrowser.addTrustedTab("about:settings#general"); return true;`,
      [ALWAYS],
    );
    const READ = `
      const doc = gBrowser.selectedBrowser.contentDocument;
      const rows = [...(doc?.querySelectorAll("#general .srow") ?? [])];
      const row = (name) => rows.find((r) => r.querySelector(".t")?.textContent === name);
      const list = row("Languages translated automatically");
      list?.scrollIntoView({ block: "center" });
      return {
        offer: row("Offer to translate pages")?.querySelector(".toggle")?.getAttribute("aria-checked") ?? null,
        languages: [...(list?.querySelectorAll(".signin-site > span") ?? [])].map((e) => e.textContent),
      };`;
    type Read = { offer: string | null; languages: string[] };
    const before = await poll(
      () => chrome<Read>(m, READ),
      (v) => v.languages.length === 2,
      15,
    );
    d[`${tag} settings`] = before;
    if (before.offer !== "true") {
      bad(`${tag}: settings has no offer switch turned on`, before);
    }
    if (before.languages.join() !== "French,German") {
      bad(
        `${tag}: settings does not list the languages always translated`,
        before,
      );
      return;
    }
    await sleep(800);
    if (real) d[`${tag} settings shot`] = await shot(win, `${tag}-settings`);
    const after = await chrome<string>(
      m,
      `gBrowser.selectedBrowser.contentDocument.querySelector("#general .signin-site button").click();
       return Services.prefs.getStringPref(arguments[0], "");`,
      [ALWAYS],
    );
    if (after !== "de") bad(`${tag}: Remove keeps the language`, after);
  }
}
