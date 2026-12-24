// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts:
//   launcher-still     nothing behind the Ctrl+T launcher moves while it
//                      opens, is open and closes, in every layout (#391).

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import { type Finding, finding, OUT, quit, sleep, start } from "./qa-core.ts";

type Prefs = Record<string, string | number | boolean>;

const SIDE = { "hune.urlbar.position": "sidebar" };
const NO_MARKS = { "browser.toolbars.bookmarks.visibility": "never" };
const compact = (mode: string): Prefs => ({
  "hune.compact.enabled": true,
  "hune.compact.mode": mode,
});

/** Name, prefs, and whether its picture is kept (day and night). */
const LAYOUTS: [string, Prefs, boolean?][] = [
  ["top", {}, true],
  ["top-nomarks", NO_MARKS],
  ["top-compact-left", compact("left")],
  ["top-compact-top", compact("top")],
  ["top-compact-full", compact("full")],
  ["side", SIDE, true],
  ["side-nomarks", { ...SIDE, ...NO_MARKS }],
  ["side-reduced", { ...SIDE, "hune.topbar.mode": "reduced" }],
  ["side-compact-left", { ...SIDE, ...compact("left") }],
  ["side-compact-full", { ...SIDE, ...compact("full") }],
  ["top-icons", {}],
  ["side-icons", SIDE],
];

const PAGE = "data:text/html,<body style='background:%23c96'><h1>Page</h1>";

const SETUP = `
  const [page, icons] = arguments;
  return (async () => {
    await PlacesUtils.bookmarks.insert({ parentGuid: PlacesUtils.bookmarks.toolbarGuid,
      url: "https://example.org/", title: "Example" });
    gBrowser.selectedBrowser.loadURI(Services.io.newURI(page),
      { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
    if (icons) document.getElementById("hune-layout-compact-icons")?.doCommand();
    return true;
  })();`;

/**
 * Presses the key and reads every box behind the launcher on each frame for
 * the next 600 ms: the largest move of each one from where it was. A box that
 * is not drawn (hidden, transparent or off the window) has no place; one that
 * appears or goes counts as a move. Bare containers are not read: they paint
 * nothing, and what they hold is.
 */
const WATCH = `
  const [key, code, vk, ctrl] = arguments;
  const boxes = () => {
    const out = {};
    const add = (name, e) => {
      if (!e) return;
      const r = e.getBoundingClientRect();
      const drawn = e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
        r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
      out[name] = drawn ? [r.x, r.y, r.width, r.height] : null;
    };
    for (const id of ["navigator-toolbox", "nav-bar", "back-button", "PanelUI-menu-button",
      "PersonalToolbar", "browser", "tabbrowser-tabbox", "vertical-tabs"]) {
      add(id, document.getElementById(id));
    }
    add("tab", gBrowser.selectedTab);
    add("page", gBrowser.selectedBrowser);
    return out;
  };
  return (async () => {
    window.focus();
    const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
    if (!tip.beginInputTransactionForTests(window)) return null;
    const from = boxes();
    const ctl = new KeyboardEvent("", { key: "Control", code: "ControlLeft", keyCode: KeyboardEvent.DOM_VK_CONTROL });
    const k = new KeyboardEvent("", { key, code, keyCode: vk });
    if (ctrl) tip.keydown(ctl);
    tip.keydown(k); tip.keyup(k);
    if (ctrl) tip.keyup(ctl);
    const moved = {};
    const until = performance.now() + 600;
    do {
      const now = boxes();
      for (const [name, a] of Object.entries(from)) {
        const b = now[name];
        const by = a && b
          ? Math.max(...a.map((v, i) => Math.abs(v - b[i])))
          : a || b ? 9999 : 0;
        // A sub-pixel re-measure of the field's place is not a move.
        if (by > 1 && !(moved[name]?.by >= by)) moved[name] = { by, from: a, to: b };
      }
      await new Promise((r) => requestAnimationFrame(r));
    } while (performance.now() < until);
    return { moved, launcher: document.documentElement.hasAttribute("hune-launcher") };
  })();`;

type Watch = { moved: Record<string, unknown>; launcher: boolean } | null;

export async function checkLauncherStill(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "launcher-still",
        what,
        JSON.stringify(got).slice(0, 3000),
        "visible bug",
        "browser-features/chrome/common/hune-launcher/index.ts",
      ),
    );
  for (const [name, prefs, pictured] of LAYOUTS) {
    for (const theme of pictured ? ["day", "night"] : ["day"]) {
      const s = await start(bin, {
        prefs: {
          "browser.aboutwelcome.enabled": false,
          "hune.onboarding.done": true,
          "hune.onboarding.shown": true,
          "browser.toolbars.bookmarks.visibility": "always",
          "hune.theme.mode": theme,
          ...prefs,
        },
      });
      const m = s.m;
      const run = `${name}-${theme}`;
      const picture = async (state: string) => {
        if (!pictured) return;
        const shot = await m.send("WebDriver:TakeScreenshot", {
          full: false,
        }) as { value: string };
        const dir = path.join(OUT, "shots");
        Deno.mkdirSync(dir, { recursive: true });
        Deno.writeFileSync(
          path.join(dir, `launcher-still-${run}-${state}.png`),
          Uint8Array.from(atob(shot.value), (c) => c.charCodeAt(0)),
        );
      };
      try {
        await m.setContext("chrome");
        await sleep(3000);
        await m.executeScript(SETUP, [PAGE, name.endsWith("-icons")]);
        await sleep(2000);
        await m.executeScript("gBrowser.selectedBrowser.focus(); return true;");
        await sleep(500);
        await picture("closed");
        const open = await m.executeScript(WATCH, [
          "t",
          "KeyT",
          84,
          true,
        ]) as Watch;
        await sleep(800);
        await picture("open");
        // The first Escape closes the list of results when it has words.
        const close = await m.executeScript(WATCH, [
          "Escape",
          "Escape",
          27,
          false,
        ]) as Watch;
        d[run] = { open, close };
        if (!open?.launcher) bad(`${run}: Ctrl+T opened no launcher`, open);
        else if (Object.keys(open.moved).length) {
          bad(`#391 ${run}: Ctrl+T moved what is behind it`, open.moved);
        }
        if (close?.launcher) bad(`${run}: Escape left the launcher up`, close);
        else if (close && Object.keys(close.moved).length) {
          bad(`#391 ${run}: closing the launcher moved things`, close.moved);
        }
      } finally {
        await quit(s);
      }
    }
  }
}
