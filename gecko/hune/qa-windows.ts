// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts, 1.0.4 lot 3 (windows and page). Checks:
// `popup-window` (#134) and `select-popup` (#156). A real window is opened on
// CI (GITHUB_ACTIONS), headless elsewhere: both work in either.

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

const HEADED = !!Deno.env.get("GITHUB_ACTIONS");

async function withHune(
  bin: string,
  prefs: Record<string, string | number | boolean>,
  fn: (s: Session) => Promise<void>,
): Promise<void> {
  const s = await start(bin, {
    headed: HEADED,
    prefs: {
      "hune.onboarding.done": true,
      "browser.shell.checkDefaultBrowser": false,
      // window.open from a page opened by the script, with no click.
      "dom.disable_open_during_load": false,
      ...prefs,
    },
  });
  try {
    await s.m.setContext("chrome");
    await sleep(3000);
    await fn(s);
  } finally {
    await quit(s);
  }
}

function pagesDir(): string {
  const dir = Deno.makeTempDirSync({ prefix: "hune-qa-windows-" });
  Deno.writeTextFileSync(
    path.join(dir, "opener.html"),
    `<!doctype html><title>Opener</title><body style="margin:0">opener`,
  );
  Deno.writeTextFileSync(
    path.join(dir, "popup.html"),
    `<!doctype html><title>Sign in</title><body style="margin:0;background:#e8f0ff;color:#111"><h1>Sign in</h1>`,
  );
  Deno.writeTextFileSync(
    path.join(dir, "select-light.html"),
    selectPage("", "#fff", "#111"),
  );
  Deno.writeTextFileSync(
    path.join(dir, "select-dark.html"),
    selectPage('<meta name="color-scheme" content="dark">', "#222", "#eee"),
  );
  return dir;
}

function selectPage(head: string, bg: string, fg: string): string {
  return `<!doctype html><html><head><title>Select</title>${head}</head>` +
    `<body style="margin:0;background:${bg};color:${fg}">` +
    `<select id="sel" style="margin:20px;font-size:20px">` +
    `<option>Alpha</option><option>Beta</option></select></body></html>`;
}

const GEOMETRY = `
  const box = (e) => {
    if (!e) return null;
    const b = e.getBoundingClientRect();
    return { l: Math.round(b.left), t: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) };
  };
  const d = win.document;
  return {
    popup: d.documentElement.hasAttribute("popup-window"),
    ready: d.documentElement.hasAttribute("hune-ready"),
    inner: win.innerWidth,
    sidebar: box(d.getElementById("sidebar-container")),
    spaces: box(d.getElementById("hune-spaces")),
    tabbox: box(d.getElementById("tabbrowser-tabbox")),
    urlbar: box(d.getElementById("urlbar")),
    readOnly: !!d.getElementById("urlbar")?.readOnly,
    radius: getComputedStyle(d.getElementById("tabbrowser-tabbox")).borderTopLeftRadius,
  };
`;

interface Box {
  l: number;
  t: number;
  w: number;
  h: number;
}
interface Geometry {
  popup: boolean;
  ready: boolean;
  inner: number;
  sidebar: Box | null;
  spaces: Box | null;
  tabbox: Box | null;
  urlbar: Box | null;
  readOnly: boolean;
  radius: string;
}

const shown = (b: Box | null) => !!b && b.w > 0 && b.h > 0;

/**
 * #134, CA-01 and CA-02: a window.open pop-up has no sidebar column, no space
 * switcher and no inset around the page, and keeps a read-only address; a normal window keeps its column, switcher and card.
 */
export async function checkPopupWindow(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const dir = pagesDir();
  const url = (name: string) => path.toFileUrl(path.join(dir, name)).href;
  for (const theme of ["day", "night"]) {
    const bad = (what: string, evidence: unknown) =>
      f.push(finding(
        "popup-window",
        `${theme}: ${what}`,
        JSON.stringify(evidence),
        "visible bug",
        "hune/chrome/theme/frame.css",
      ));
    await withHune(bin, { "hune.theme.mode": theme }, async ({ m }) => {
      await openTab(m, url("opener.html"));
      await sleep(1000);
      await m.executeScript(
        `window.open(arguments[0], "popup", "popup=yes,width=500,height=640"); return true;`,
        [url("popup.html")],
      );
      await m.setContext("chrome");
      const lookup = (which: "popup" | "main") => `
        const wins = [...Services.wm.getEnumerator("navigator:browser")];
        const win = wins.find((w) => w.document.documentElement.hasAttribute("popup-window")) ?? null;
        const main = wins.find((w) => w !== win);
        const target = ${which === "popup" ? "win" : "main"};
        if (!target) return null;
        return (() => { const win = target; ${GEOMETRY} })();
      `;
      const popup = await poll(
        () => m.executeScript(lookup("popup")),
        (g: Geometry | null) => !!g && g.ready && shown(g.urlbar),
        30,
      ) as Geometry | null;
      const main = await m.executeScript(lookup("main")) as Geometry | null;
      d[theme] = { popup, main };
      if (!popup) {
        bad("no pop-up window opened", null);
        return;
      }
      if (shown(popup.sidebar)) {
        bad("the pop-up shows the sidebar column", popup.sidebar);
      }
      if (shown(popup.spaces)) {
        bad("the pop-up shows the space switcher", popup.spaces);
      }
      const t = popup.tabbox;
      if (!t || t.l !== 0 || t.w !== popup.inner) {
        bad("the page does not fill the pop-up's width", {
          tabbox: t,
          inner: popup.inner,
        });
      }
      if (parseFloat(popup.radius) > 0) {
        bad("the page keeps its rounded card in the pop-up", popup.radius);
      }
      if (!shown(popup.urlbar)) bad("the address is missing", popup.urlbar);
      if (!popup.readOnly) bad("the address is not read-only", popup.readOnly);
      // CA-02: the normal window keeps its layout.
      if (
        !main || !shown(main.sidebar) || !shown(main.spaces) ||
        !main.tabbox || main.tabbox.l <= 0 || main.tabbox.t <= 0 ||
        !(parseFloat(main.radius) > 0)
      ) {
        bad("the normal window lost its column, switcher or page card", main);
      }
      try {
        const handles: string[] = await m.send("WebDriver:GetWindowHandles");
        await m.send("WebDriver:SwitchToWindow", {
          handle: handles[handles.length - 1],
        });
        Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
        Deno.writeFileSync(
          path.join(OUT, "shots", `popup-window-${theme}.png`),
          await m.takeScreenshot({ full: false }),
        );
      } catch { /* the geometry is the proof; a shot is a help */ }
    });
  }
}

/**
 * #156, CA-03 and CA-04: a <select> dropdown follows the page's colour scheme
 * (a light page gives a light list in Hune's night theme, a dark page a dark
 * one in day), and Hune's own menus keep their theme.
 */
export async function checkSelectPopup(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const dir = pagesDir();
  const url = (name: string) => path.toFileUrl(path.join(dir, name)).href;
  const cases: Array<[string, string, "light" | "dark"]> = [
    ["night", "select-light.html", "light"],
    ["day", "select-dark.html", "dark"],
  ];
  for (const [theme, page, scheme] of cases) {
    const bad = (what: string, evidence: unknown) =>
      f.push(finding(
        "select-popup",
        `${theme} theme, ${scheme} page: ${what}`,
        JSON.stringify(evidence),
        "visible bug",
        "hune/chrome/theme/menus.css",
      ));
    await withHune(bin, { "hune.theme.mode": theme }, async ({ m }) => {
      await openTab(m, url(page));
      await sleep(1500);
      const at = await m.executeScript(
        `const b = document.getElementById("sel").getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2];`,
      ) as number[];
      await m.setContext("chrome");
      const seen = await m.executeScript(
        `return (async () => {
          const [cx, cy] = arguments[0];
          const br = gBrowser.selectedBrowser.getBoundingClientRect();
          const send = (type, buttons) => window.synthesizeMouseEvent(type, br.left + cx, br.top + cy,
            { button: 0, buttons, clickCount: 1 }, { toWindow: true, isAsyncEnabled: false });
          send("mousemove", 0); send("mousedown", 1); send("mouseup", 0);
          let pop = null;
          for (let i = 0; i < 50; i++) {
            pop = document.querySelector("#ContentSelectDropdown > menupopup");
            if (pop && pop.state === "open") break;
            await new Promise((r) => setTimeout(r, 100));
          }
          if (!pop || pop.state !== "open") return null;
          const item = pop.querySelector("menuitem");
          const root = getComputedStyle(document.documentElement);
          const menu = getComputedStyle(document.getElementById("tabContextMenu"));
          return {
            popupId: pop.id,
            scheme: getComputedStyle(pop).colorScheme,
            pageScheme: pop.style.colorScheme,
            panel: getComputedStyle(pop).getPropertyValue("--panel-background").trim(),
            itemRadius: item ? getComputedStyle(item).borderTopLeftRadius : null,
            itemFont: item ? getComputedStyle(item).fontFamily : null,
            huneFont: root.getPropertyValue("--hune-font").trim(),
            menuPanel: menu.getPropertyValue("--panel-background").trim(),
            menuScheme: menu.colorScheme,
            huneMenu: root.getPropertyValue("--hune-popup").trim(),
            huneScheme: root.colorScheme,
          };
        })();`,
        [at],
      ) as Record<string, string | null> | null;
      d[`${theme}-${scheme}`] = seen;
      if (!seen) {
        bad("the dropdown did not open", null);
        return;
      }
      if (seen.popupId !== "ContentSelectDropdownPopup") {
        bad(
          "the select list's popup is not the #ContentSelectDropdownPopup that menus.css excludes",
          seen,
        );
      }
      if (seen.scheme !== scheme || seen.scheme !== seen.pageScheme) {
        bad("the list does not follow the page's colour scheme", seen);
      }
      if (seen.panel === seen.huneMenu) {
        bad("the list is painted with Hune's menu surface", seen);
      }
      if (!seen.itemRadius || !seen.itemFont || !seen.huneFont) {
        bad("the list has no option, or Hune's font token is missing", seen);
      } else {
        if (seen.itemRadius === "8px") {
          bad("the options take Hune's menu rows", seen);
        }
        const hune = seen.huneFont.split(",")[0].replaceAll(/["']/g, "");
        if (seen.itemFont.includes(hune)) {
          bad("the options take Hune's font", seen);
        }
      }
      // CA-04: a Hune menu keeps Hune's surface and scheme.
      if (
        !seen.huneMenu || seen.menuPanel !== seen.huneMenu ||
        seen.menuScheme !== (theme === "night" ? "dark" : "light")
      ) {
        bad("a Hune menu lost its theme", seen);
      }
    });
  }
}
