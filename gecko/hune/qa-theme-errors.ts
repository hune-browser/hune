// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: `theme-errors`, the error pages Hune keeps from
// Firefox and the last about: pages left in Firefox's look wear Hune's
// design (the error block and the about: lists of hune/chrome/theme/
// pages.css), day and night. A refused connection, a refused port and the
// crashed-tab page are one 520 px column at 22 % of the height under Hune's
// icon of their kind (a line drawing over the gust: errors/offline.svg,
// security.svg, crashed.svg), the buttons on the left; about:about,
// about:processes and about:policies are in Hune's type. Shots in shots/theme-errors-<page>-<theme>.png.

import * as path from "@std/path";
import type { MarionetteClient } from "../tools/src/browser_connector.ts";
import {
  type Finding,
  finding,
  openTab,
  OUT,
  poll,
  quit,
  sleep,
  start,
} from "./qa-core.ts";

/** One error page, measured in its own document. */
export interface ErrorMeasure {
  /** The block's top over the page's height. */
  top: number;
  gust: string;
  gustWidth: string;
  /** The first button's left edge minus the block's. */
  buttonOffset: number | null;
  font: string;
}

/** Content script: the error page's block (light DOM or net-error-card's shadow tree). */
export const MEASURE_ERROR = `
  const card = document.querySelector("net-error-card");
  const root = card?.shadowRoot ?? document;
  const block = root.querySelector(".felt-privacy-container") ??
    document.getElementById("errorPageContainer") ??
    document.querySelector("body > #main.container");
  if (!block) return null;
  const r = block.getBoundingClientRect();
  if (!r.height) return null;
  const before = getComputedStyle(block, "::before");
  const button = root.querySelector("moz-button, button");
  const title = root.querySelector("h1") ?? block;
  return {
    top: Math.round((r.top / innerHeight) * 100) / 100,
    gust: before.backgroundImage + " " + before.maskImage,
    gustWidth: before.width,
    buttonOffset: button ? Math.round(button.getBoundingClientRect().left - r.left) : null,
    font: getComputedStyle(title).fontFamily,
  };`;

/** What is not Hune's on an error page; empty when it is. */
export function errorFaults(m: ErrorMeasure, icon: string): string[] {
  const out: string[] = [];
  if (m.top < 0.15 || m.top > 0.3) {
    out.push(`block at ${Math.round(m.top * 100)} % of the height, not 22 %`);
  }
  if (!m.gust.includes(icon)) {
    out.push(`not Hune's ${icon} (${m.gust.slice(0, 80)})`);
  }
  if (m.gustWidth !== "64px") out.push(`icon ${m.gustWidth} wide, not 64px`);
  if (m.buttonOffset !== null && Math.abs(m.buttonOffset) > 2) {
    out.push(`buttons ${m.buttonOffset} px from the block's left edge`);
  }
  if (!/^"?Red Hat Display/.test(m.font)) out.push(`title in ${m.font}`);
  return out;
}

/**
 * Opens url in a new tab and follows it: an error page or an about: page
 * can load in another process than the tab started in, which discards the
 * browsing context Marionette was on; then the tab's new handle (the last
 * one) is taken.
 */
async function openSettled(m: MarionetteClient, url: string): Promise<void> {
  await openTab(m, url);
  for (let i = 0; i < 20; i++) {
    await sleep(500);
    try {
      if (await m.executeScript("return document.readyState;") === "complete") {
        return;
      }
    } catch {
      const handles: string[] = await m.send("WebDriver:GetWindowHandles");
      await m.send("WebDriver:SwitchToWindow", {
        handle: handles[handles.length - 1],
      });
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

const ABOUT = ["about:about", "about:processes", "about:policies"];

/** theme-errors: the error pages and the last about: pages, day and night. */
export async function checkThemeErrors(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
  const pages: Array<[string, string, string]> = [
    ["neterror", `http://127.0.0.1:${freePort()}/`, "errors/offline.svg"],
    // A refused port (25 is on Firefox's banned list): Firefox gives this
    // error no illustration of its own, so net-error-card shows its
    // security-error one, which takes Hune's shield, never the crashed tab's.
    ["deniedport", "http://127.0.0.1:25/", "errors/security.svg"],
    // A certificate error, the page the visual bench opens (error-cert).
    [
      "certerror",
      "about:certerror?e=nssBadCert&u=https%3A//expired.example.org/&c=UTF-8&d=%20",
      "errors/security.svg",
    ],
    [
      "tabcrashed",
      "about:tabcrashed?e=tabcrashed&u=about%3Ablank&c=UTF-8",
      "errors/crashed.svg",
    ],
  ];
  for (const theme of ["day", "night"] as const) {
    const s = await start(bin, {
      prefs: {
        "hune.theme.mode": theme,
        "browser.aboutwelcome.enabled": false,
        "hune.onboarding.done": true,
      },
    });
    const rows: Record<string, unknown> = {};
    // Shoots the PDF page, then looks for Firefox's "PDF editor" card (#420).
    const noPromo = async (url: string, shot: string) => {
      const height = Number(
        await s.m.executeScript(
          "return document.getElementById('promo')?.getBoundingClientRect().height ?? 0;",
        ),
      );
      rows[`${url} card`] = height;
      await s.m.setContext("chrome");
      await Deno.writeFile(
        path.join(OUT, "shots", `theme-errors-${shot}-${theme}.png`),
        await s.m.takeScreenshot({ full: false }),
      );
      await s.m.setContext("content");
      if (height > 0) {
        f.push(finding(
          "theme-errors",
          `${url} (${theme}) shows the PDF editor card`,
          `#promo is ${height} px high`,
          "visible bug",
          "hune/prefs/hune.js",
        ));
      }
    };
    try {
      for (const [id, url, icon] of pages) {
        await openSettled(s.m, url);
        const m = await poll(
          () =>
            s.m.executeScript(MEASURE_ERROR) as Promise<ErrorMeasure | null>,
          Boolean,
          15,
        );
        await sleep(400);
        await s.m.setContext("chrome");
        await Deno.writeFile(
          path.join(OUT, "shots", `theme-errors-${id}-${theme}.png`),
          await s.m.takeScreenshot({ full: false }),
        );
        if (!m) {
          rows[id] = "not shown";
          f.push(finding(
            "theme-errors",
            `${id} (${theme}): no error block`,
            `${url} showed no error block within 15 s`,
            "visible bug",
          ));
          continue;
        }
        const faults = errorFaults(m, icon);
        rows[id] = { ...m, faults };
        if (faults.length) {
          f.push(finding(
            "theme-errors",
            `${id} (${theme}) is not drawn in Hune's design`,
            faults.join("; "),
            "visible bug",
            "hune/chrome/theme/pages.css",
          ));
        }
      }
      for (const url of ABOUT) {
        await openSettled(s.m, url);
        await sleep(1500);
        const font = String(
          await s.m.executeScript(
            "return getComputedStyle(document.querySelector('h1') ?? document.body).fontFamily;",
          ),
        );
        rows[url] = font;
        await s.m.setContext("chrome");
        await Deno.writeFile(
          path.join(OUT, "shots", `theme-errors-${url.slice(6)}-${theme}.png`),
          await s.m.takeScreenshot({ full: false }),
        );
        if (!/^"?Red Hat Display/.test(font)) {
          f.push(finding(
            "theme-errors",
            `${url} (${theme}) is in Firefox's type`,
            `title in ${font}`,
            "visible bug",
            "hune/chrome/theme/pages.css",
          ));
        }
      }
      // about:pdf wears Hune's canvas, and about:rights (Firefox's Terms of
      // Use) opens the licences instead (#412).
      await openSettled(s.m, "about:pdf");
      await sleep(1500);
      await noPromo("about:pdf", "pdf");
      const canvas = String(
        await s.m.executeScript(
          "return getComputedStyle(document.documentElement).getPropertyValue('--background-color-canvas');",
        ),
      );
      rows["about:pdf"] = canvas;
      if (!/#FBF6EE|#0E0C11/i.test(canvas)) {
        f.push(finding(
          "theme-errors",
          `about:pdf (${theme}) is in Firefox's colours`,
          `canvas ${canvas}`,
          "visible bug",
          "hune/chrome/theme/pages.css",
        ));
      }
      await openSettled(s.m, "about:pdf#features");
      await sleep(1500);
      await noPromo("about:pdf#features", "pdf-features");
      await s.m.setContext("chrome");
      await s.m.executeScript(
        "gBrowser.selectedTab = gBrowser.addTrustedTab('about:blank'); " +
          "gBrowser.selectedBrowser.fixupAndLoadURIString('about:rights', " +
          "{ triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });",
      );
      const rights = await poll(
        () =>
          s.m.executeScript(
            "return gBrowser.selectedBrowser.currentURI.spec;",
          ) as Promise<string>,
        (u) => u === "about:license",
        15,
      );
      rows["about:rights"] = rights;
      if (rights !== "about:license") {
        f.push(finding(
          "theme-errors",
          `about:rights (${theme}) does not open the licences`,
          `ended on ${rights}`,
          "visible bug",
          "browser-features/chrome/common/hune-pages/index.ts",
        ));
      }
    } finally {
      d[theme] = rows;
      await quit(s);
    }
  }
}
