// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: #410.
//   urlbar-rest   a text typed in the address field (or the field emptied)
//                 and left without Enter: out of the field the bar shows the
//                 page's address with its shield, icon and tools, also after
//                 history.pushState and a tab switch; back in the field the
//                 typed text is there, as in Firefox. At rest the site tools
//                 icon is drawn in the shield's colour, day and night,
//                 address on top and in the sidebar.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import { type Finding, finding, OUT, quit, sleep, start } from "./qa-core.ts";
import { serve } from "./qa-onboarding.ts";

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
};

const BACKSPACE = "\uE003";

type State = {
  value: string;
  valid: boolean;
  label: string;
  tools: boolean;
  trust: boolean;
  focused: boolean;
};

/**
 * Each icon's drawn colour: the pixel of its box farthest from the box's most
 * common one (its background).
 */
const COLOURS = `
  return ["#trust-icon", "#hune-site-tools-button > .urlbar-icon"].map((sel) => {
    const r = document.querySelector(sel).getBoundingClientRect();
    const W = Math.round(r.width), H = Math.round(r.height);
    const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d");
    g.drawWindow(window, Math.floor(r.x), Math.floor(r.y), W, H, "rgb(255,0,255)");
    const d = g.getImageData(0, 0, W, H).data;
    const px = [], freq = new Map();
    for (let i = 0; i < d.length; i += 4) {
      const p = [d[i], d[i + 1], d[i + 2]];
      px.push(p);
      freq.set(p.join(), (freq.get(p.join()) ?? 0) + 1);
    }
    const bg = [...freq].sort((a, b) => b[1] - a[1])[0][0].split(",").map(Number);
    const far = (p) => p.reduce((n, v, i) => n + Math.abs(v - bg[i]), 0);
    return px.reduce((best, p) => far(p) > far(best) ? p : best, bg);
  });`;

export async function checkUrlbarRest(
  bin: string,
  data: Record<string, unknown>,
  findings: Finding[],
): Promise<void> {
  const srv = serve(() =>
    new Response("<!doctype html><title>rest</title><body>rest", {
      headers: { "content-type": "text/html" },
    })
  );
  const s = await start(bin, { prefs: QUIET });
  const m = s.m;
  const states: Record<string, State> = {};
  try {
    await m.setContext("chrome");
    await sleep(3000);
    const run = async <T>(script: string, args: unknown[] = []) =>
      await m.executeScript(script, args) as T;
    const read = () =>
      run<State>(`
        const shown = (id) => {
          const e = document.getElementById(id);
          if (!e) return false;
          const c = getComputedStyle(e);
          return e.getBoundingClientRect().width > 0 && c.display !== "none" && c.visibility !== "hidden";
        };
        return {
          value: gURLBar.value,
          valid: gURLBar.getAttribute("pageproxystate") === "valid",
          label: document.getElementById("hune-urlbar-domain")?.textContent ?? "",
          tools: shown("hune-site-tools-button"),
          trust: shown("trust-icon-container") || shown("tracking-protection-icon-container"),
          focused: gURLBar.focused,
        };`);
    const load = async (page: string) => {
      await run(
        "gBrowser.userTypedValue = null; gURLBar.handleRevert(); gBrowser.selectedBrowser.focus(); openTrustedLinkIn(arguments[0], 'current');",
        [`${srv.origin}/${page}`],
      );
      await sleep(1000);
    };
    const type = async (keys: string[]) => {
      await run("gURLBar.select();");
      await m.send("WebDriver:PerformActions", {
        actions: [{
          type: "key",
          id: "kb",
          actions: keys.flatMap((value) => [
            { type: "keyDown", value },
            { type: "keyUp", value },
          ]),
        }],
      });
      await sleep(500);
    };
    const leave = async () => {
      await run("gURLBar.view.close(); gBrowser.selectedBrowser.focus();");
      await sleep(600);
    };
    const push = async (page: string) => {
      await m.setContext("content");
      await m.executeScript("history.pushState({}, '', arguments[0]);", [
        `/${page}`,
      ]);
      await m.setContext("chrome");
      await sleep(800);
    };
    /** Out of the field: the page's address and its three marks. */
    const atRest = async (step: string, page: string) => {
      const state = states[step] = await read();
      if (
        !state.value.endsWith(`/${page}`) ||
        !state.label.endsWith(`/${page}`) ||
        !state.valid || !state.tools || !state.trust
      ) {
        findings.push(
          finding(
            "urlbar-rest",
            step,
            `the bar is not the page's: ${JSON.stringify(state)}`,
            "visible bug",
          ),
        );
      }
    };
    const back = async (step: string, typed: string) => {
      await run("gURLBar.focus();");
      await sleep(400);
      const state = states[step] = await read();
      if (state.value !== typed) {
        findings.push(
          finding(
            "urlbar-rest",
            step,
            `the typed text did not come back: ${JSON.stringify(state)}`,
            "visible bug",
          ),
        );
      }
      await leave();
    };

    await load("icons");
    for (const position of ["top", "sidebar"]) {
      for (const [theme, dark] of [["day", 0], ["night", 1]] as const) {
        await run(
          "Services.prefs.setStringPref('hune.urlbar.position', arguments[0]); Services.prefs.setIntPref('ui.systemUsesDarkTheme', arguments[1]);",
          [position, dark],
        );
        await sleep(1500);
        const [shield, tools] = await run<number[][]>(COLOURS);
        const apart = Math.max(...shield.map((v, i) => Math.abs(v - tools[i])));
        data[`icons ${position} ${theme}`] = { shield, tools };
        if (apart > 24) {
          findings.push(
            finding(
              "urlbar-rest",
              `site tools icon, ${position}, ${theme}`,
              `drawn ${tools} beside the shield's ${shield}`,
              "cosmetic",
            ),
          );
        }
      }
    }
    await run(
      "Services.prefs.clearUserPref('hune.urlbar.position'); Services.prefs.clearUserPref('ui.systemUsesDarkTheme');",
    );
    await sleep(1500);

    await load("typed");
    await type(["x", "y"]);
    await leave();
    await atRest("typed, left", "typed");
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await Deno.writeFile(
      path.join(OUT, "shots", "urlbar-rest.png"),
      await m.takeScreenshot({ full: false }),
    );
    await push("pushed");
    await atRest("typed, left, pushState", "pushed");
    await run(
      "gBrowser.selectedTab = gBrowser.addTrustedTab('about:blank'); gURLBar.focus();",
    );
    await sleep(600);
    await run("gBrowser.removeTab(gBrowser.selectedTab);");
    await leave();
    await atRest("typed, tab switch", "pushed");
    await back("typed, back in the field", "xy");

    await load("emptied");
    await type([BACKSPACE]);
    await leave();
    await atRest("emptied, left", "emptied");
    await back("emptied, back in the field", "");
  } finally {
    data.states = states;
    await quit(s);
    await srv.close();
  }
}
