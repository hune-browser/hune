// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts for the small faults of #426, each measured on
// the built browser: texts cut in the site panel and the bookmarks page,
// pages that scroll sideways in a small window, the panel of "Add a new
// container", the contrast of an address by day, a theme changed twice in a
// row, the memory line of the menu and the New tab page's short titles.

import { type Finding, finding, quit, sleep, start } from "./qa-core.ts";
import { serve } from "./qa-onboarding.ts";
import type { MarionetteClient } from "../tools/src/browser_connector.ts";

const PREFS = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "hune.theme.mode": "day",
  "browser.newtab.preload": false,
};

async function chrome<T>(m: MarionetteClient, script: string): Promise<T> {
  await m.setContext("chrome");
  // A function, so that a script may await.
  return await m.executeScript(`return (async () => {${script}})();`) as T;
}

async function content<T>(m: MarionetteClient, script: string): Promise<T> {
  await m.setContext("content");
  return await m.executeScript(script) as T;
}

/** Elements of `selector` whose text does not fit their box. */
const CUT = (selector: string) =>
  `[...document.querySelectorAll(${JSON.stringify(selector)})]
     .filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 1)
     .map((e) => e.textContent.trim().slice(0, 60))`;

/** Opens a page of the browser in the selected tab. */
async function open(m: MarionetteClient, url: string): Promise<void> {
  await chrome(
    m,
    `openTrustedLinkIn(${JSON.stringify(url)}, "current"); return true;`,
  );
  await sleep(2500);
}

type Note = (name: string, value: unknown, good: boolean, what: string) => void;

/** The sideways scroll of the library and memory pages at 800 x 600. */
async function checkPages(m: MarionetteClient, note: Note): Promise<void> {
  const long = "x".repeat(300);
  await chrome(
    m,
    `window.resizeTo(800, 600);
     gBrowser.addTrustedTab("data:text/html,<title>${long}</title>");
     return true;`,
  );
  for (const url of ["about:bookmarks", "about:history", "about:usage"]) {
    await open(m, url);
    const r = await content<{ window: number; page: number }>(
      m,
      `const e = document.documentElement;
       return { window: e.clientWidth, page: e.scrollWidth };`,
    );
    note(
      `${url} 800x600`,
      r,
      r.page <= r.window + 1,
      "the page scrolls sideways",
    );
  }
}

/** The site panel and the bookmarks page's folders, in a long language. */
async function checkCutTexts(
  m: MarionetteClient,
  note: Note,
  lang: string,
  site: string,
): Promise<void> {
  // The toolbar's folder, the longest name, is listed once it holds something.
  await chrome(
    m,
    `const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
     await PlacesUtils.bookmarks.insert({ parentGuid: PlacesUtils.bookmarks.toolbarGuid, url: "https://toolbar.example/", title: "qa" });
     return true;`,
  );
  await open(m, "about:bookmarks");
  const folders = await content<string[]>(
    m,
    `return ${CUT("#folders .t")};`,
  );
  note(
    `${lang} folder names`,
    folders,
    !folders.length,
    "a folder's name is cut",
  );
  await chrome(m, `window.resizeTo(800, 600); return true;`);
  await sleep(1500);
  const covered = await content<string[]>(
    m,
    `const title = document.querySelector(".hp-head h1");
     const range = document.createRange();
     range.selectNodeContents(title);
     const a = range.getBoundingClientRect();
     return [...document.querySelectorAll(".hp-head :is(.field, button, .select)")]
       .filter((e) => {
         const b = e.getBoundingClientRect();
         return b.width && b.left < a.right - 1 && b.right > a.left + 1 &&
           b.top < a.bottom - 1 && b.bottom > a.top + 1;
       }).map((e) => e.className);`,
  );
  note(
    `${lang} title 800x600`,
    covered,
    !covered.length,
    "the page's title is under its tools",
  );
  for (const page of ["bookmarks", "history"]) {
    if (page === "history") await open(m, "about:history");
    const lines = await content<number>(
      m,
      `const y = [...document.querySelectorAll(".hp-head :is(h1, .field, button, .select)")]
         .map((e) => e.getBoundingClientRect()).filter((b) => b.width)
         .map((b) => (b.top + b.bottom) / 2);
       return Math.max(...y) - Math.min(...y) < 24 ? 1 : 2;`,
    );
    note(
      `${lang} ${page} header 800x600`,
      lines,
      lines === 1,
      "the tools take two lines",
    );
  }
  await chrome(m, `window.resizeTo(1440, 900); return true;`);
  // A site: the panel has no summary on another kind of page.
  await open(m, site);
  await chrome(
    m,
    `document.getElementById("hune-site-tools-button").click(); return true;`,
  );
  await sleep(2000);
  const panel = await chrome<
    { open: string; cut: string[]; lines: number; extensions: string }
  >(
    m,
    `const p = document.getElementById("hune-site-tools-panel");
     const head = p.querySelector(".hune-tools-head > span");
     return {
       open: p.state,
       cut: ${
      CUT(
        "#hune-site-tools-panel :is(.hune-tools-sum, .hune-tools-tile > span:last-child)",
      )
    },
       lines: (() => {
         const sum = p.querySelector(".hune-tools-sum");
         const range = document.createRange();
         range.selectNodeContents(sum);
         // By height: Arabic letters and digits do not share a top.
         return Math.round(range.getBoundingClientRect().height /
           parseFloat(getComputedStyle(sum).lineHeight));
       })(),
       extensions: [...head.childNodes]
         .filter((n) => !n.hidden).map((n) => n.textContent).join(""),
     };`,
  );
  note(
    `${lang} site panel`,
    panel,
    panel.open === "open" && !panel.cut.length,
    "a text of the site panel is cut",
  );
  note(
    `${lang} site summary`,
    panel.lines,
    panel.lines === 1,
    "the summary of the site takes two lines",
  );
  note(
    `${lang} extensions title`,
    panel.extensions,
    !panel.extensions.includes("·"),
    "the title keeps its dot with no extension",
  );
  await chrome(
    m,
    `document.getElementById("hune-site-tools-panel").hidePopup(); return true;`,
  );
}

async function checkContainerPanel(
  m: MarionetteClient,
  note: Note,
): Promise<void> {
  await chrome(
    m,
    `const { ContainerCreationPanel } = ChromeUtils.importESModule(
       "chrome://browser/content/usercontext/ContainerCreationPanel.mjs", { global: "current" });
     ContainerCreationPanel.open(window); return true;`,
  );
  await sleep(2000);
  const r = await chrome<{ state: string; anchor: string }>(
    m,
    `const p = document.getElementById("containerCreation-panel");
     const r = { state: p.state,
       anchor: getComputedStyle(document.getElementById("userContext-icons")).display };
     p.hidePopup();
     return r;`,
  );
  note(
    "new container panel",
    r,
    r.state === "open" && r.anchor !== "none",
    "Add a new container has nothing to open on",
  );
}

/** WCAG contrast of an "rgb(r, g, b)" colour on the list's cream. */
function contrast(color: string): number {
  const light = (rgb: number[]) => {
    const [r, g, b] = rgb.map((v) => {
      const c = v / 255;
      return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
    });
    return .2126 * r + .7152 * g + .0722 * b + .05;
  };
  const rgb = color.match(/\d+/g)!.slice(0, 3).map(Number);
  return light([255, 250, 243]) / light(rgb);
}

async function checkAddressColour(
  m: MarionetteClient,
  note: Note,
): Promise<void> {
  await chrome(
    m,
    `const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
     await PlacesUtils.history.insert({ url: "https://contrast.example/page", title: "qa contrast", visits: [{ transition: 2 }] });
     gURLBar.focus();
     gURLBar.search("contrast.example");
     return true;`,
  );
  await sleep(2000);
  const color = await chrome<string>(
    m,
    `const url = [...document.querySelectorAll(".urlbarView-row:not([selected]) .urlbarView-url")]
       .find((e) => e.getBoundingClientRect().width);
     const color = url ? getComputedStyle(url).color : "";
     gURLBar.view.close();
     gBrowser.selectedBrowser.focus();
     return color;`,
  );
  const ratio = color ? contrast(color) : 0;
  note(
    "address colour by day",
    { color, ratio },
    ratio >= 4.5,
    "an address of the list is hard to read",
  );
}

async function checkThemeTwice(
  m: MarionetteClient,
  note: Note,
): Promise<void> {
  await chrome(
    m,
    `Services.console.reset();
     Services.prefs.setStringPref("hune.theme.mode", "night");
     Services.prefs.setStringPref("hune.theme.mode", "day");
     return true;`,
  );
  await sleep(2000);
  const lines = await chrome<string[]>(
    m,
    `return Services.console.getMessageArray().map((e) => String(e.message))
       .filter((t) => t.includes("Skipped ViewTransition"));`,
  );
  note(
    "theme changed twice",
    lines,
    !lines.length,
    "an error in the console",
  );
}

async function checkMemoryLine(
  m: MarionetteClient,
  note: Note,
): Promise<void> {
  await chrome(m, `PanelUI.show(); return true;`);
  await sleep(2000);
  const r = await chrome<{ without: number; with: number }>(
    m,
    `const item = document.getElementById("hune-appmenu-memory");
     const label = item.querySelector(".toolbarbutton-text");
     const figure = item.getAttribute("shortcut");
     const width = () => label.getBoundingClientRect().width;
     item.removeAttribute("shortcut");
     const before = width();
     item.setAttribute("shortcut", "612 MB");
     const after = width();
     if (figure) item.setAttribute("shortcut", figure);
     PanelUI.hide();
     return { without: before, with: after };`,
  );
  note(
    "memory line",
    r,
    r.without > 0 && Math.abs(r.without - r.with) < 1,
    "the line moves when its figure comes",
  );
}

async function checkShortTitles(
  m: MarionetteClient,
  note: Note,
): Promise<void> {
  await chrome(
    m,
    `const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
     const titles = ["Docs", "A very long title of a page that takes its room", "Another long title of a page read often", "The third long title among the recent links", "The fourth long title among the recent links"];
     await PlacesUtils.history.insertMany(titles.map((title, i) => ({
       url: "https://site" + i + ".example/", title,
       visits: [{ transition: 2 }, { transition: 2 }, { transition: 2 }],
     })));
     // Without a frecency a page is not listed; the page does not wait for it.
     await Cc["@mozilla.org/places/frecency-recalculator;1"].getService(Ci.nsIObserver)
       .wrappedJSObject.recalculateSomeFrecencies();
     return true;`,
  );
  await sleep(2000);
  await open(m, "about:newtab");
  await sleep(2000);
  const r = await content<{ names: string[]; cut: string[] }>(
    m,
    `return { names: [...document.querySelectorAll(".sites .name")].map((e) => e.textContent),
       cut: ${CUT(".sites .name")} };`,
  );
  note(
    "new tab short title",
    r,
    r.names.includes("Docs") && !r.cut.includes("Docs"),
    "a short title is cut beside long ones",
  );
}

export async function checkSmallFaults(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const note: Note = (name, value, good, what) => {
    d[name] = value;
    if (good) return;
    f.push(finding(
      "small-faults",
      `${name}: ${what}`,
      JSON.stringify(value),
      "visible bug",
      "hune/chrome",
    ));
  };
  const site = serve(() =>
    new Response("<!doctype html><title>qa</title><p>qa", {
      headers: { "content-type": "text/html" },
    })
  );
  try {
    for (const lang of ["en-US", "fr", "de", "ar"]) {
      const s = await start(bin, {
        prefs: { ...PREFS, "intl.locale.requested": lang },
      });
      try {
        await sleep(3000);
        // First: the New tab page shows what this profile has visited.
        if (lang === "en-US") await checkShortTitles(s.m, note);
        await checkCutTexts(s.m, note, lang, `${site.origin}/`);
        if (lang === "en-US") {
          await checkContainerPanel(s.m, note);
          await checkAddressColour(s.m, note);
          await checkThemeTwice(s.m, note);
          await checkMemoryLine(s.m, note);
          await checkPages(s.m, note);
        }
      } finally {
        await quit(s);
      }
    }
  } finally {
    await site.close();
  }
}
