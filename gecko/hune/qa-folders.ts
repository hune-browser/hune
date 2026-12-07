// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts for v0.9 P3 (docs/plans/v0.9.md, CA-30 to
// CA-32, design/refonte/09-folders.html): tab folders made from the
// panel menu's New folder (RC6), from the tab menu and as a drop of a tab onto
// another makes them; a name, a free colour and an icon chosen in Hune's
// editor; folding (and the tabs' sleep), moving tabs, deleting; the folder
// kept after a restart; shown only in its space; no "group" in the menus,
// in English then in French. Each start is a fresh profile in the sandbox
// of qa-sandbox.ts, headless.

import type { MarionetteClient } from "../tools/src/browser_connector.ts";
import {
  type Finding,
  finding,
  poll,
  quit,
  type Session,
  type Severity,
  sleep,
  start,
} from "./qa-core.ts";

const PREFS = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "browser.startup.page": 3,
  "hune.theme.mode": "day",
  // The fold check below wants the sleep at once (RC5 added a delay).
  "hune.tabs.folderSleepDelay": 0,
};

/** "Group" in the languages of the run (CA-32). */
const GROUP = /group|groupe/i;

async function chrome<T>(
  m: MarionetteClient,
  script: string,
  args: unknown[] = [],
): Promise<T> {
  await m.setContext("chrome");
  return await m.executeScript(script, args) as T;
}

interface FolderState {
  id: string;
  label: string;
  collapsed: boolean;
  tabs: number;
  icon: string | null;
  drawnIcon: boolean;
  iconColour: string | null;
  away: boolean;
  labelShown: boolean;
  look: { color: string; icon: string } | null;
}

/** Every folder of the window, as drawn, with its kept look. */
const FOLDERS = `
  const looks = JSON.parse(Services.prefs.getStringPref("hune.tabs.folders", "{}"));
  return gBrowser.getAllTabGroups().map((g) => {
    const icon = g.querySelector(".hune-folder-icon");
    const box = g.querySelector(".tab-group-label-container");
    return { id: g.id, label: g.label, collapsed: g.collapsed, tabs: g.tabs.length,
      icon: g.getAttribute("hune-folder"), drawnIcon: !!icon?.querySelector("svg path"),
      iconColour: icon ? getComputedStyle(icon).color : null,
      away: g.hasAttribute("hune-folder-away"),
      labelShown: !!box && getComputedStyle(box).display !== "none",
      look: looks[g.id] ?? null };
  });`;

/** Fills Hune's folder editor and presses its main button. */
const FILL_EDITOR = `
  const [name, preset, hex, icon] = arguments;
  const card = document.querySelector("#hune-folder-editor .hfe-card");
  if (!card) return "no editor";
  const field = card.querySelector(".hfe-name");
  field.value = name;
  field.dispatchEvent(new Event("input"));
  if (hex) {
    card.querySelector(".hfe-color-custom").click();
    const h = card.querySelector(".hfe-hex");
    h.value = hex;
    h.dispatchEvent(new Event("input"));
  } else card.querySelectorAll(".hfe-color:not(.hfe-color-custom)")[preset].click();
  card.querySelector('.hfe-icon[data-icon="' + icon + '"]').click();
  const words = card.textContent;
  card.querySelector(".hfe-ok").click();
  return words;`;

const EDITOR_OPEN =
  `return !!document.querySelector("#hune-folder-editor:not(.closing)");`;

const FIREFOX_PANEL = `return gBrowser.tabGroupMenu?.panel?.state ?? "none";`;

/** The tab menu opened on a tab: its shown entries, by id and label. */
async function openTabMenu(
  m: MarionetteClient,
  tabIndex: number,
): Promise<{ id: string; label: string }[]> {
  await chrome(
    m,
    `gBrowser.selectedTab = gBrowser.tabs[arguments[0]];
     gBrowser.translateTabContextMenu();`,
    [tabIndex],
  );
  await sleep(400);
  await chrome(
    m,
    `const menu = document.getElementById("tabContextMenu");
     window.__huneQaMenu = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
     menu.openPopup(gBrowser.selectedTab, "after_start", 0, 0, true);`,
  );
  await chrome(m, "return window.__huneQaMenu.then(() => true);");
  await sleep(300);
  return await chrome(
    m,
    `return [...document.getElementById("tabContextMenu").children]
       .filter((el) => !el.hidden && getComputedStyle(el).display !== "none" && el.localName !== "menuseparator")
       .map((el) => ({ id: el.id, label: el.getAttribute("label") ?? el.textContent }));`,
  );
}

const closeMenus = (m: MarionetteClient) =>
  chrome(
    m,
    `for (const id of ["tabContextMenu", "hune-folder-menu"]) document.getElementById(id)?.hidePopup();`,
  );

/**
 * CA-30, CA-31, CA-32: folders made three ways, with their name, colour and
 * icon kept after a restart; folded, filled and emptied; shown only in
 * their space; deleted keeping or closing their tabs; "folder", never
 * "group", in English and in French.
 */
export async function checkFolders(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (
    what: string,
    got: unknown,
    severity: Severity = "visible bug",
  ) => f.push(finding("folders", what, JSON.stringify(got), severity));
  const words: string[] = [];
  const noGroup = (where: string, texts: string[]) => {
    for (const t of texts) {
      words.push(t);
      if (GROUP.test(t)) fail(`"group" shows in ${where}: ${t}`, texts);
    }
  };

  let s: Session = await start(bin, {
    prefs: { ...PREFS, "intl.locale.requested": "en-US" },
  });
  let m = s.m;
  const profile = s.profile;
  try {
    await sleep(3000);
    const folders = () => chrome<FolderState[]>(m, FOLDERS);
    const editorOpen = () => chrome<boolean>(m, EDITOR_OPEN);

    // 1. "New folder" of the panel's right-click menu (RC6, B2: no button
    // any more): the editor, then a folder with a new tab in it, its name,
    // a free colour and an icon.
    const entry = await chrome<{ label: string; ok: boolean }>(
      m,
      `return (async () => {
         const menu = document.getElementById("hune-layout-menu");
         if (!menu) return { ok: false, label: "" };
         const shown = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
         document.getElementById("vertical-tabs-newtab-button").dispatchEvent(new MouseEvent("contextmenu",
           { bubbles: true, cancelable: true, screenX: window.screenX + 60, screenY: window.screenY + 160 }));
         await Promise.race([shown, new Promise((ok) => setTimeout(ok, 3000))]);
         const item = document.getElementById("hune-panel-new-folder");
         const label = item?.getAttribute("label") ?? "";
         item?.doCommand();
         menu.hidePopup();
         return { ok: !!item, label };
       })();`,
    );
    d.button = entry;
    if (!entry.ok) {
      fail(
        "no New folder in the panel's menu",
        entry,
        "blocks daily use",
      );
      return;
    }
    noGroup("the panel menu's New folder", [entry.label]);
    if (!await poll(editorOpen, Boolean, 5)) {
      fail("New folder opens no editor", false, "blocks daily use");
      return;
    }
    noGroup(
      "the editor",
      [
        await chrome<string>(m, FILL_EDITOR, [
          "Recipes",
          0,
          "#b45aa0",
          "coffee",
        ]),
      ],
    );
    await sleep(800);
    if (await editorOpen()) fail('"Create" leaves the editor open', true);
    let list = await folders();
    const recipes = list.find((x) => x.label === "Recipes");
    d.fromButton = recipes ?? list;
    if (!recipes) {
      fail("New folder made no folder", list, "blocks daily use");
    } else {
      if (recipes.tabs !== 1) {
        fail("a new folder does not hold one new tab", recipes);
      }
      if (
        recipes.look?.color !== "#b45aa0" || recipes.look?.icon !== "coffee"
      ) {
        fail("the chosen colour and icon are not kept", recipes);
      }
      if (recipes.icon !== "coffee" || !recipes.drawnIcon) {
        fail("the folder row does not show its icon", recipes);
      }
      if (recipes.iconColour !== "rgb(180, 90, 160)") {
        fail("the folder's icon is not in its colour (day)", recipes);
      }
    }

    // 2. The tab menu: "Add to a new folder", no "group" entry.
    await chrome(m, `gBrowser.addTrustedTab("about:robots");`);
    await sleep(1200);
    const tabCount = await chrome<number>(m, "return gBrowser.tabs.length;");
    const menu = await openTabMenu(m, tabCount - 1);
    d.tabMenu = menu;
    noGroup("the tab menu", menu.map((x) => x.label));
    for (const id of ["hune-folder-tab-new", "hune-folder-tab-move"]) {
      if (!menu.some((x) => x.id === id)) {
        fail(`the tab menu has no ${id}`, menu);
      }
    }
    await chrome(
      m,
      `document.getElementById("hune-folder-tab-new").doCommand();`,
    );
    await closeMenus(m);
    if (!await poll(editorOpen, Boolean, 5)) {
      fail('"Add to a new folder" opens no editor', menu, "blocks daily use");
    } else {
      await chrome(m, FILL_EDITOR, ["Reading", 5, "", "book"]);
      await sleep(800);
    }
    list = await folders();
    const reading = list.find((x) => x.label === "Reading");
    d.fromTabMenu = reading ?? list;
    if (!reading || reading.tabs !== 1) {
      fail('"Add to a new folder" does not put the tab in a new folder', list);
    } else if (
      reading.look?.color !== "#4c8cc4" || reading.look?.icon !== "book"
    ) {
      fail("the preset colour or the icon is not kept", reading);
    }

    // 3. "Move to folder": a loose tab into "Recipes".
    await chrome(m, `gBrowser.addTrustedTab("about:license");`);
    await sleep(1200);
    const last = await chrome<number>(m, "return gBrowser.tabs.length - 1;");
    await openTabMenu(m, last);
    const moved = await chrome<{ targets: string[]; group: string | null }>(
      m,
      `return (async () => {
         const menu = document.getElementById("hune-folder-tab-move");
         const popup = menu.menupopup ?? menu.querySelector("menupopup");
         const shown = new Promise((ok) => popup.addEventListener("popupshown", ok, { once: true }));
         menu.open = true;
         await Promise.race([shown, new Promise((ok) => setTimeout(ok, 2000))]);
         const targets = [...popup.children].map((el) => el.getAttribute("label"));
         const tab = gBrowser.selectedTab;
         [...popup.children].find((el) => el.getAttribute("label") === "Recipes")?.doCommand();
         return { targets, group: tab.group?.label ?? null };
       })();`,
    );
    await closeMenus(m);
    d.moveTo = moved;
    noGroup("the move menu", moved.targets);
    if (moved.group !== "Recipes") {
      fail('"Move to folder" does not move the tab', moved);
    }

    // 4. A tab dropped onto another (the call Firefox's drop makes): Hune's
    // editor, never Firefox's panel; Escape undoes the folder, then again
    // with a name.
    const dropped = (name: string) =>
      chrome(
        m,
        `const a = gBrowser.addTrustedTab("about:robots"), b = gBrowser.addTrustedTab("about:license");
         window.__huneQaDrop = [a, b];
         gBrowser.addTabGroup([b, a], { insertBefore: a,
           metricsContext: gBrowser.TabMetrics.userTriggeredContext(gBrowser.TabMetrics.METRIC_SOURCE.DRAG_AND_DROP) });
         return arguments[0];`,
        [name],
      );
    await dropped("cancel");
    const afterDrop = {
      editor: await poll(editorOpen, Boolean, 5),
      firefox: await chrome<string>(m, FIREFOX_PANEL),
    };
    d.drop = afterDrop;
    if (!afterDrop.editor) {
      fail("a dropped tab opens no folder editor", afterDrop);
    }
    if (afterDrop.firefox === "open" || afterDrop.firefox === "showing") {
      fail("Firefox's group panel opens", afterDrop);
    }
    await chrome(
      m,
      `document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));`,
    );
    await sleep(800);
    const undone = await chrome<boolean>(
      m,
      "return window.__huneQaDrop.every((t) => !t.group && t.isConnected);",
    );
    d.dropCancelled = undone;
    if (!undone) {
      fail("Escape in the editor does not undo a dropped folder", undone);
    }
    await dropped("keep");
    if (await poll(editorOpen, Boolean, 5)) {
      await chrome(m, FILL_EDITOR, ["Dropped", 3, "", "leaf"]);
      await sleep(800);
    }
    list = await folders();
    if (!list.some((x) => x.label === "Dropped" && x.tabs === 2)) {
      fail("a dropped tab does not make a folder of two", list);
    }

    // 5. Fold: the count shows, the folder's other tabs go to sleep.
    const fold = await chrome<
      { collapsed: boolean; count: string; display: string }
    >(
      m,
      `const g = gBrowser.getAllTabGroups().find((x) => x.label === "Recipes");
       gBrowser.selectedTab = gBrowser.getAllTabGroups().find((x) => x.label === "Reading").tabs[0];
       g.labelElement.click();
       const c = g.querySelector(".hune-folder-count");
       return { collapsed: g.collapsed, count: c?.textContent ?? "", display: c ? getComputedStyle(c).display : "none" };`,
    );
    d.fold = fold;
    if (!fold.collapsed) fail("a click on the folder does not fold it", fold);
    if (fold.display === "none" || fold.count !== "2") {
      fail(
        "a folded folder does not show the number of its tabs",
        fold,
        "cosmetic",
      );
    }
    const asleep = await poll(
      () =>
        chrome<boolean[]>(
          m,
          `return gBrowser.getAllTabGroups().find((x) => x.label === "Recipes").tabs.map((t) => t.hasAttribute("pending"));`,
        ),
      (v) => v.length > 0 && v.every(Boolean),
      10,
    );
    d.foldSleep = asleep;
    if (!asleep?.every(Boolean)) {
      // The unload itself is Firefox's. When it refuses even a loose tab
      // here (the QA window), the folder is judged on what Hune asked it
      // to unload: the folded folder's two tabs, through both unload calls.
      const p = await chrome<{
        probe: { sleeping?: number; hasUnload?: string }[] | null;
        looseSleeps: boolean;
      }>(
        m,
        `return (async () => {
           const loose = gBrowser.addTrustedTab("about:robots");
           await new Promise((r) => setTimeout(r, 1500));
           try { await gBrowser.explicitUnloadTabs([loose]); } catch (e) {}
           const looseSleeps = loose.hasAttribute("pending") || (gBrowser.discardBrowser(loose, true) && loose.hasAttribute("pending"));
           gBrowser.removeTab(loose);
           return { probe: window.__huneFolderSleep ?? null, looseSleeps };
         })();`,
      );
      d.foldProbe = p;
      const asked = p.probe?.[0];
      if (
        p.looseSleeps || asked?.sleeping !== 2 || asked.hasUnload !== "function"
      ) {
        fail("a folded folder's tabs do not sleep", { asleep, p });
      } else {
        d.foldSleepNote =
          "Firefox refuses to unload any tab in this window; Hune asked for both tabs";
      }
    }
    await chrome(
      m,
      `gBrowser.getAllTabGroups().find((x) => x.label === "Recipes").labelElement.click();`,
    );
    d.beforeRestart = await folders();
    if (
      await chrome<string>(m, FIREFOX_PANEL) === "open"
    ) fail("Firefox's group panel is open", "open");
  } finally {
    await quit(s);
  }

  // 6. The same profile again, in French: the folders, their names, colours
  // and icons are back.
  s = await start(bin, {
    profile,
    prefs: { ...PREFS, "intl.locale.requested": "fr" },
  });
  m = s.m;
  try {
    await sleep(4000);
    const folders = () => chrome<FolderState[]>(m, FOLDERS);
    const back = await poll(
      folders,
      (v) =>
        ["Recipes", "Reading", "Dropped"].every((n) =>
          v.some((x) => x.label === n)
        ),
      20,
    );
    d.afterRestart = back;
    for (
      const [name, color, icon] of [
        ["Recipes", "#b45aa0", "coffee"],
        ["Reading", "#4c8cc4", "book"],
        ["Dropped", "#6f9a6b", "leaf"],
      ] as const
    ) {
      const x = back.find((g) => g.label === name);
      if (!x) {
        fail(
          `the folder ${name} is gone after a restart`,
          back,
          "blocks daily use",
        );
        continue;
      }
      if (
        x.icon !== icon || !x.drawnIcon || (color && x.look?.color !== color)
      ) {
        fail(`the folder ${name} lost its colour or icon after a restart`, x);
      }
    }

    // French words: the tab menu, the folder's menu.
    const count = await chrome<number>(m, "return gBrowser.tabs.length;");
    const menu = await openTabMenu(m, count - 1);
    await closeMenus(m);
    noGroup("the tab menu (French)", menu.map((x) => x.label));
    const folderMenu = await chrome<
      { state: string; items: { id: string; label: string }[] }
    >(
      m,
      `return (async () => {
         const g = gBrowser.getAllTabGroups().find((x) => x.label === "Reading");
         const menu = document.getElementById("hune-folder-menu");
         const shown = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
         g.labelElement.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true,
           screenX: window.screenX + 100, screenY: window.screenY + 200 }));
         await Promise.race([shown, new Promise((ok) => setTimeout(ok, 3000))]);
         return { state: menu.state, items: [...menu.children].filter((el) => el.localName === "menuitem")
           .map((el) => ({ id: el.id, label: el.getAttribute("label") ?? "" })) };
       })();`,
    );
    d.folderMenu = folderMenu;
    d.firefoxPanelOnRightClick = await chrome<string>(m, FIREFOX_PANEL);
    if (folderMenu.state !== "open") {
      fail("a right click on a folder opens no folder menu", folderMenu);
    }
    if (d.firefoxPanelOnRightClick === "open") {
      fail("a right click on a folder opens Firefox's group panel", "open");
    }
    noGroup("the folder menu (French)", folderMenu.items.map((x) => x.label));
    await closeMenus(m);

    // 7. Spaces: a folder shows only in the space it was made in.
    const spaces = await chrome<{ a: string; b: string }>(
      m,
      `const a = window.workspacesFuncs.getSelectedWorkspaceID();
       const b = window.workspacesFuncs.createNoNameWorkspace();
       return { a, b };`,
    );
    await sleep(2500);
    const inB = await folders();
    d.otherSpace = { spaces, folders: inB };
    if (inB.some((x) => x.labelShown)) {
      fail("a folder shows in another space", inB);
    }
    await chrome(m, "window.workspacesFuncs.changeWorkspace(arguments[0]);", [
      spaces.a,
    ]);
    await sleep(2500);
    const inA = await folders();
    d.ownSpace = inA;
    if (!inA.every((x) => x.labelShown)) {
      fail("a folder is gone from its space", inA);
    }

    // 8. Delete: keep the tabs, then close them.
    const removal = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const byName = (n) => gBrowser.getAllTabGroups().find((x) => x.label === n);
         const run = async (name, id) => {
           const g = byName(name), ids = g.tabs.map((t) => t.linkedPanel), gid = g.id;
           const menu = document.getElementById("hune-folder-menu");
           const shown = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
           g.labelElement.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true,
             screenX: window.screenX + 100, screenY: window.screenY + 200 }));
           await Promise.race([shown, new Promise((ok) => setTimeout(ok, 3000))]);
           document.getElementById(id).doCommand();
           menu.hidePopup();
           await new Promise((ok) => setTimeout(ok, 1500));
           const open = new Set([...gBrowser.tabs].map((t) => t.linkedPanel));
           return { folderLeft: !!byName(name), tabsLeft: ids.filter((x) => open.has(x)).length,
             tabs: ids.length, lookLeft: gid in JSON.parse(Services.prefs.getStringPref("hune.tabs.folders", "{}")) };
         };
         return { keep: await run("Dropped", "hune-folder-ungroup"),
           close: await run("Reading", "hune-folder-delete") };
       })();`,
    );
    d.delete = removal;
    const keep = removal.keep as {
      folderLeft: boolean;
      tabsLeft: number;
      tabs: number;
    };
    const close = removal.close as { folderLeft: boolean; tabsLeft: number };
    if (keep.folderLeft || keep.tabsLeft !== keep.tabs) {
      fail('"Delete folder, keep the tabs" did not keep them', keep);
    }
    if (close.folderLeft || close.tabsLeft !== 0) {
      fail('"Delete folder and close its tabs" did not close them', close);
    }
    d.words = words;
  } finally {
    await quit(s);
  }
}
