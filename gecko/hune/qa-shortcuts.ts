// SPDX-License-Identifier: MPL-2.0
//
// QA check `panel-shortcuts` (#281): Firefox's History and Bookmarks side
// panels never open. The View menu, the sidebar picker and the palette end in
// SidebarController.show() / toggle(); Ctrl+H, Ctrl+J, Ctrl+Shift+H,
// Ctrl+Shift+O and Ctrl+Shift+A are real key events. Each ends on one tab of
// Hune's page (the address of pageFor()), whatever the number of presses,
// with the side panel closed. A panel restored at start (showInitially) is
// hidden again; toggle() closes a panel left open when the setting turns off;
// another panel (synced tabs, as an extension's) still opens; with
// `hune.sidebar.upstreamPanels` on, the History panel opens again.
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
import { pageFor } from "../browser-features/chrome/common/hune-pages/url.ts";

const FILE = "gecko/browser-features/chrome/common/hune-pages/index.ts";

const KEYS = `
  const [c, shift] = arguments;
  window.focus();
  const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
  if (!tip.beginInputTransactionForTests(window)) return false;
  const ctrl = new KeyboardEvent("", { key: "Control", code: "ControlLeft", keyCode: KeyboardEvent.DOM_VK_CONTROL });
  const sh = new KeyboardEvent("", { key: "Shift", code: "ShiftLeft", keyCode: KeyboardEvent.DOM_VK_SHIFT });
  const e = new KeyboardEvent("", { key: shift ? c.toUpperCase() : c, code: "Key" + c.toUpperCase(), keyCode: c.toUpperCase().charCodeAt(0), shiftKey: !!shift });
  tip.keydown(ctrl); if (shift) tip.keydown(sh);
  tip.keydown(e); tip.keyup(e);
  if (shift) tip.keyup(sh); tip.keyup(ctrl);
  return true;`;

const STATE = `
  const [about] = arguments;
  return {
    tabs: gBrowser.tabs.filter((t) => t.linkedBrowser.currentURI.spec === about).length,
    panel: SidebarController.isOpen ? SidebarController.currentID : "",
    uris: gBrowser.tabs.map((t) => t.linkedBrowser.currentURI.spec),
  };`;

interface State {
  tabs: number;
  panel: string;
  uris: string[];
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
    const call = async (script: string) =>
      await m.executeScript(
        `return (async () => { try { ${script} } catch (e) { return String(e); } return true; })();`,
      );
    const pref = (on: boolean) =>
      m.executeScript(
        `Services.prefs.setBoolPref("hune.sidebar.upstreamPanels", ${on}); return true;`,
      );
    const closeAll = async () => {
      await call(`SidebarController.hide();`);
      await m.executeScript(
        `for (const t of [...gBrowser.tabs]) if (t !== gBrowser.selectedTab) gBrowser.removeTab(t); return true;`,
      );
      await sleep(500);
    };

    const history = pageFor("history");
    const bookmarks = pageFor("bookmarks");
    const downloads = pageFor("downloads");
    const extensions = pageFor("extensions");

    for (
      const [id, about] of [
        ["viewHistorySidebar", history],
        ["viewBookmarksSidebar", bookmarks],
      ]
    ) {
      await call(`await SidebarController.show("${id}");`);
      await expect(`show ${id}`, about, 1);
      await call(`await SidebarController.toggle("${id}");`);
      await call(`await SidebarController.show("${id}");`);
      await expect(`again ${id}`, about, 1);
    }

    // The View menu's items: the same commands as the broadcasters.
    for (
      const [item, about] of [
        ["menu_historySidebar", history],
        ["menu_bookmarksSidebar", bookmarks],
      ]
    ) {
      const found = await m.executeScript(
        `const e = document.getElementById("${item}"); if (!e) return false; e.doCommand(); return true;`,
      );
      d[`menu ${item}`] = found;
      if (found) await expect(`menu ${item}`, about, 1);
    }

    for (
      const [key, shift, about] of [
        ["h", false, history],
        ["j", false, downloads],
        ["h", true, history],
        ["o", true, bookmarks],
        ["a", true, extensions],
      ] as const
    ) {
      const name = `Ctrl+${shift ? "Shift+" : ""}${key.toUpperCase()}`;
      await closeAll();
      if (key === "a") {
        // The key's letter comes from a localised string: with none, the
        // shortcut does not exist in this build (nothing of Hune's).
        const el = await m.executeScript(
          `return document.getElementById("key_openAddons")?.outerHTML ?? "";`,
        ) as string;
        d["key_openAddons"] = el;
        if (!/\skey="[^"]+"/.test(el) && !/\skeycode=/.test(el)) continue;
      }
      await m.executeScript(KEYS, [key, shift]);
      await expect(name, about, 1);
      await m.executeScript(KEYS, [key, shift]);
      await expect(`${name} twice`, about, 1);
    }

    // A panel that is not History or Bookmarks (an extension's goes the
    // same way) still opens.
    await closeAll();
    const other = await m.executeScript(
      `return SidebarController.sidebars.has("viewTabsSidebar");`,
    );
    if (other) {
      await call(`await SidebarController.show("viewTabsSidebar");`);
      await sleep(1500);
      const x = await state(history);
      d["other panel"] = x;
      if (x.panel !== "viewTabsSidebar") {
        bad("another side panel does not open", x);
      }
      await call(`SidebarController.hide();`);
    }

    // A panel restored at start: Firefox's own code runs, the panel is
    // hidden again and its saved state cleared.
    await closeAll();
    await call(`await SidebarController.showInitially("viewHistorySidebar");`);
    await sleep(1500);
    const restored = await m.executeScript(
      `return { panel: SidebarController.isOpen ? SidebarController.currentID : "",
        command: document.getElementById("sidebar-box")?.getAttribute("sidebarcommand") ?? "" };`,
    ) as { panel: string; command: string };
    d["restored panel"] = restored;
    if (restored.panel !== "" || restored.command !== "") {
      bad("a restored History panel stays on screen or in the box", restored);
    }
    await call(`await SidebarController.toggle("viewHistorySidebar");`);
    await expect("toggle after a restored panel", history, 1);

    // The setting on, then off with the panel open: toggle() closes it.
    await closeAll();
    await pref(true);
    await call(`await SidebarController.show("viewHistorySidebar");`);
    await sleep(1500);
    const back = await state(history);
    d["upstreamPanels on"] = back;
    if (back.panel !== "viewHistorySidebar") {
      bad(
        "hune.sidebar.upstreamPanels on: the History panel does not open",
        back,
      );
    }
    await pref(false);
    await call(`await SidebarController.toggle("viewHistorySidebar");`);
    await expect("toggle with the panel open, setting off", history, 1);
  } finally {
    await quit(s);
  }
}
