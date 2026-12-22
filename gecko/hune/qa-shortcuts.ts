// SPDX-License-Identifier: MPL-2.0
//
// QA check `panel-shortcuts` (#281): Firefox's History and Bookmarks side panels
// never open. The View menu, the sidebar picker and the palette all end in
// SidebarController.show() / toggle(); Ctrl+H and Ctrl+J are real key events.
// Each ends on one tab of Hune's page (about:history, about:bookmarks,
// about:hune-downloads), whatever the number of presses, and the side panel
// stays closed. With `hune.sidebar.upstreamPanels` on, the panel opens again.
//
//   deno run -A hune/qa.ts --only panel-shortcuts

import {
  type Finding,
  finding,
  openTab,
  quit,
  sleep,
  start,
} from "./qa-core.ts";

const FILE = "gecko/browser-features/chrome/common/hune-pages/index.ts";

const KEYS = `
  const [c] = arguments;
  window.focus();
  const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
  if (!tip.beginInputTransactionForTests(window)) return false;
  const ctrl = new KeyboardEvent("", { key: "Control", code: "ControlLeft", keyCode: KeyboardEvent.DOM_VK_CONTROL });
  const e = new KeyboardEvent("", { key: c, code: "Key" + c.toUpperCase(), keyCode: c.toUpperCase().charCodeAt(0) });
  tip.keydown(ctrl); tip.keydown(e); tip.keyup(e); tip.keyup(ctrl);
  return true;`;

const STATE = `
  const [about] = arguments;
  return {
    tabs: gBrowser.tabs.filter((t) => t.linkedBrowser.currentURI.spec === about).length,
    panel: SidebarController.isOpen ? SidebarController.currentID : "",
  };`;

interface State {
  tabs: number;
  panel: string;
}

export async function checkPanelShortcuts(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "panel-shortcuts",
        what,
        JSON.stringify(got).slice(0, 2000),
        "visible bug",
        FILE,
      ),
    );
  const s = await start(bin, {
    prefs: {
      "hune.onboarding.done": true,
      "hune.onboarding.shown": true,
      "browser.aboutwelcome.enabled": false,
    },
  });
  const { m } = s;
  try {
    await sleep(3000);
    await openTab(m, "about:robots");
    await m.setContext("chrome");
    const state = async (about: string) =>
      await m.executeScript(STATE, [about]) as State;
    const expect = async (what: string, about: string, tabs: number) => {
      await sleep(1500);
      const x = await state(about);
      d[what] = x;
      if (x.tabs !== tabs || x.panel !== "") {
        bad(
          `${what}: ${tabs} tab(s) of ${about} and no side panel expected`,
          x,
        );
      }
    };
    const call = async (script: string) => {
      await m.executeScript(
        `return (async () => { try { ${script} } catch (e) { return String(e); } return true; })();`,
      );
    };

    for (
      const [id, about] of [
        ["viewHistorySidebar", "about:history"],
        ["viewBookmarksSidebar", "about:bookmarks"],
      ]
    ) {
      await call(`await SidebarController.show("${id}");`);
      await expect(`show ${id}`, about, 1);
      await call(`await SidebarController.toggle("${id}");`);
      await call(`await SidebarController.show("${id}");`);
      await expect(`again ${id}`, about, 1);
    }

    for (
      const [key, about] of [
        ["h", "about:history"],
        ["j", "about:hune-downloads"],
      ]
    ) {
      await m.executeScript(KEYS, [key]);
      await expect(`Ctrl+${key.toUpperCase()}`, about, 1);
      await m.executeScript(KEYS, [key]);
      await expect(`Ctrl+${key.toUpperCase()} twice`, about, 1);
    }

    await m.executeScript(
      `Services.prefs.setBoolPref("hune.sidebar.upstreamPanels", true); return true;`,
    );
    await call(`await SidebarController.show("viewHistorySidebar");`);
    await sleep(1500);
    const back = await state("about:history");
    d["upstreamPanels on"] = back;
    if (back.panel !== "viewHistorySidebar") {
      bad(
        "hune.sidebar.upstreamPanels on: the history panel does not open",
        back,
      );
    }
    await call(`SidebarController.hide();`);
  } finally {
    await quit(s);
  }
}
