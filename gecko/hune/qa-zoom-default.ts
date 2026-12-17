// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts for #226.
//   zoom-default  the default zoom of Settings is the page's normal state:
//                 at 200 % a page opens at 200 % with the address field's
//                 zoom button hidden; Ctrl+Plus shows it; Ctrl+0 and a click
//                 on it go back to 200 % (not 100 %) and hide it again; at
//                 the default 100 % nothing changes. Shots of the button
//                 (default, zoomed away) by day and by night.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import {
  type Finding,
  finding,
  openTab,
  OUT,
  quit,
  sleep,
  start,
} from "./qa-core.ts";
import { serve } from "./qa-onboarding.ts";

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
};

interface Read {
  zoom: number;
  bc: number;
  hidden: boolean;
  text: string;
}

/** What is wrong with a read against the level the page should sit at. */
export function zoomDefaultFaults(
  read: Read,
  want: { zoom: number; hidden: boolean; above?: boolean },
): string[] {
  const out: string[] = [];
  if (want.above) {
    if (read.zoom < want.zoom + 0.05) {
      out.push(`zoom ${read.zoom}, want above ${want.zoom}`);
    }
  } else if (Math.abs(read.zoom - want.zoom) > 0.011) {
    out.push(`zoom ${read.zoom}, want ${want.zoom}`);
  }
  if (read.hidden !== want.hidden) {
    out.push(
      `button ${read.hidden ? "hidden" : `shown "${read.text}"`}, want ${
        want.hidden ? "hidden" : "shown"
      }`,
    );
  }
  return out;
}

export async function checkZoomDefault(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "zoom-default",
        what,
        JSON.stringify(got).slice(0, 3000),
        "visible bug",
        "browser-features/chrome/common/hune-zoom/index.ts",
      ),
    );
  const site = serve((req) =>
    new Response(
      `<!doctype html><title>Zoom default</title><body style='margin:0;height:3000px;font:20px sans-serif'><p>page ${
        new URL(req.url).pathname
      }</p>`,
      { headers: { "content-type": "text/html" } },
    )
  );
  const s = await start(bin, { prefs: QUIET });
  const m = s.m;
  const steps: Record<string, Read> = {};
  const chrome = async <T>(script: string, args: unknown[] = []) => {
    await m.setContext("chrome");
    return await m.executeScript(script, args) as T;
  };
  const read = async (
    label: string,
    want: { zoom: number; hidden: boolean; above?: boolean },
  ) => {
    await sleep(1300);
    const r = await chrome<Read>(`
      const p = document.getElementById("hune-zoom-indicator");
      return { zoom: ZoomManager.zoom,
        bc: gBrowser.selectedBrowser.browsingContext.fullZoom,
        hidden: !p || p.hidden || p.hasAttribute("hune-leaving"),
        text: p?.querySelector("span")?.textContent ?? "" };`);
    steps[label] = r;
    const faults = zoomDefaultFaults(r, want);
    if (faults.length) bad(`${label}: ${faults.join("; ")}`, { [label]: r });
    return r;
  };
  const setDefault = (percent: number) =>
    chrome(
      `const [v] = arguments;
      const cps = Cc["@mozilla.org/content-pref/service;1"].getService(Ci.nsIContentPrefService2);
      return new Promise((r) => cps.setGlobal("browser.content.full-zoom", v, null,
        { handleCompletion: () => r(true), handleError: () => r(false) }));`,
      [percent / 100],
    );
  const key = (k: string, code: string, vk: string, ctrl = true) =>
    chrome(
      `const [k, code, vk, ctrl] = arguments;
      window.focus();
      gBrowser.selectedBrowser.focus();
      const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
      if (!tip.beginInputTransactionForTests(window)) return false;
      const mk = (a, c, v) => new KeyboardEvent("", { key: a, code: c, keyCode: KeyboardEvent["DOM_VK_" + v] });
      const c = mk("Control", "ControlLeft", "CONTROL");
      if (ctrl) tip.keydown(c);
      const e = mk(k, code, vk);
      tip.keydown(e); tip.keyup(e);
      if (ctrl) tip.keyup(c);
      return true;`,
      [k, code, vk, ctrl],
    );
  // Ctrl+Plus; the command itself when this keyboard layout has no such key.
  const zoomIn = async () => {
    const before = await chrome<number>(`return ZoomManager.zoom;`);
    await key("=", "Equal", "EQUALS");
    await sleep(700);
    const after = await chrome<number>(`return ZoomManager.zoom;`);
    if (after > before + 0.01) return;
    d.zoomInByCommand = true;
    await chrome(`goDoCommand("cmd_fullZoomEnlarge"); return true;`);
  };
  // One notch of Ctrl+wheel out, as the wheel sends it.
  const wheelOut = () =>
    chrome(
      `const b = gBrowser.selectedBrowser.getBoundingClientRect();
      window.windowUtils.sendWheelEvent(b.left + 300, b.top + 200, 0, 3, 0,
        WheelEvent.DOM_DELTA_LINE, Ci.nsIDOMWindowUtils.MODIFIER_CONTROL, 0, 1, 0);
      return true;`,
    );
  const shot = async (name: string) => {
    try {
      Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
      await Deno.writeFile(
        path.join(OUT, "shots", `zoom-default-${name}.png`),
        await m.takeScreenshot({ full: false }),
      );
    } catch { /* a shot is evidence, not the check */ }
  };
  const open = async (url: string) => {
    await openTab(m, url);
    await m.setContext("chrome");
    await sleep(2500);
  };
  try {
    await sleep(3000);
    let n = 0;
    for (const percent of [200, 100]) {
      const base = percent / 100;
      await setDefault(percent);
      await open(`${site.origin}/p${++n}`);
      await read(`${percent}:open`, { zoom: base, hidden: true });
      // Ctrl+Plus: one step above the default, the button shown.
      await zoomIn();
      await read(`${percent}:plus`, { zoom: base, hidden: false, above: true });
      // Ctrl+0: back to the default, not to 100 %.
      await key("0", "Digit0", "0");
      await read(`${percent}:ctrl0`, { zoom: base, hidden: true });
      // The button: the same way back.
      await zoomIn();
      await read(`${percent}:plus2`, {
        zoom: base,
        hidden: false,
        above: true,
      });
      await chrome(
        `document.getElementById("hune-zoom-indicator").click(); return true;`,
      );
      await read(`${percent}:button`, { zoom: base, hidden: true });
      // A page opened later still sits at the default.
      await open(`${site.origin}/p${++n}`);
      await read(`${percent}:next`, { zoom: base, hidden: true });
      // A zoom out by the wheel, on a document loaded at the default:
      // Escape goes back to the default.
      await wheelOut();
      const out = await read(`${percent}:wheel`, {
        zoom: base - 0.1,
        hidden: false,
      });
      if (out.zoom >= base - 0.01) {
        bad(`${percent}:wheel did not zoom out`, out);
      }
      await key("Escape", "Escape", "ESCAPE", false);
      await read(`${percent}:escape`, { zoom: base, hidden: true });
      if (percent === 200) {
        for (const theme of ["day", "night"]) {
          await chrome(
            `Services.prefs.setStringPref("hune.theme.mode", arguments[0]); return true;`,
            [theme],
          );
          await sleep(1200);
          await shot(`${theme}-default`);
          await zoomIn();
          await sleep(1300);
          await shot(`${theme}-away`);
          await key("0", "Digit0", "0");
          await sleep(1300);
        }
      }
    }
    d.steps = steps;
  } finally {
    await quit(s);
    await site.close();
  }
}
