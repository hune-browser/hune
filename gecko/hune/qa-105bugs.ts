// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts for two 1.0.5 bugs. link-start (#405): after every
// tab was closed, a start by a link holds the link's tab alone; real and
// pinned tabs come back; a start with no link shows the New Tab page; a link
// that is only a download leaves Hune open with it, and the file complete.
// settings-spaces (#403): Settings lists the spaces the sidebar shows.

import * as path from "@std/path";
import {
  type Finding,
  finding,
  OUT,
  poll,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";
import type { MarionetteClient } from "../tools/src/browser_connector.ts";

/** The download served: its bytes come over about three seconds. */
const CHUNK = 64 * 1024;
const CHUNKS = 6;

function download(): Response {
  let sent = 0;
  return new Response(
    new ReadableStream({
      async pull(c) {
        await sleep(500);
        c.enqueue(new Uint8Array(CHUNK));
        if (++sent === CHUNKS) c.close();
      },
    }),
    {
      headers: {
        "content-type": "application/zip",
        "content-disposition": 'attachment; filename="qa.zip"',
        "content-length": String(CHUNK * CHUNKS),
      },
    },
  );
}

const PREFS = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "browser.startup.page": 3,
};

async function chrome<T>(m: MarionetteClient, script: string): Promise<T> {
  await m.setContext("chrome");
  return await m.executeScript(script) as T;
}

/** Each tab as its address, "pinned:" before a pinned one. */
const TABS = `return [...gBrowser.tabs].map((t) =>
  (t.pinned ? "pinned:" : "") + (JSON.parse(ChromeUtils.importESModule(
    "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs",
  ).SessionStore.getTabState(t)).entries?.at(-1)?.url ??
    t.linkedBrowser.currentURI.spec)).map((u) => u.replace("about:home", "about:newtab")).sort();`;

export async function checkLinkStart(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    (req) =>
      new URL(req.url).pathname.endsWith(".zip")
        ? download()
        : new Response("<!doctype html><title>qa</title><p>link start qa</p>", {
          headers: { "content-type": "text/html" },
        }),
  );
  const downloads = Deno.makeTempDirSync({ prefix: "hune-qa-downloads-" });
  const prefs = {
    ...PREFS,
    "browser.download.folderList": 2,
    "browser.download.dir": downloads,
    "browser.download.useDownloadDir": true,
    "browser.download.always_ask_before_handling_new_types": false,
  };
  const at = (p: string) => `http://127.0.0.1:${server.addr.port}/${p}`;
  let s: Session | null = null;
  let profile: string | undefined;
  const launch = async (args: string[] = []) => {
    s = await start(bin, { prefs, profile, args });
    profile = s.profile;
    await sleep(4000);
    return s.m;
  };
  const stop = async () => {
    await quit(s!);
    s = null;
  };
  const expect = async (name: string, want: string[]) => {
    const sorted = [...want].sort();
    const got = await poll(
      () => chrome<string[]>(s!.m, TABS),
      (v) => JSON.stringify(v) === JSON.stringify(sorted),
      10,
    ).catch(() => chrome<string[]>(s!.m, TABS));
    d[name] = got;
    if (JSON.stringify(got) !== JSON.stringify(sorted)) {
      f.push(finding(
        "link-start",
        `${name}: unexpected tabs`,
        JSON.stringify({ got, want: sorted }),
        "visible bug",
        "hune/chrome/modules/HuneLinkStart.sys.mjs",
      ));
    }
  };
  /** After a link that was only a download: the New Tab is still there, beside
   * at most the empty tab Firefox may keep for the download. */
  const expectKept = async (name: string) => {
    const got = await chrome<string[]>(s!.m, TABS);
    d[name] = got;
    if (
      !got.includes("about:newtab") ||
      got.some((u) => u !== "about:newtab" && u !== "about:blank")
    ) {
      f.push(finding(
        "link-start",
        `${name}: unexpected tabs`,
        JSON.stringify(got),
        "visible bug",
        "hune/chrome/modules/HuneLinkStart.sys.mjs",
      ));
    }
  };
  /** The session's downloads, once done: Hune must still answer. */
  const downloaded = async (name: string) => {
    const got = await poll(
      () =>
        chrome<{ done: boolean; size: number }[]>(
          s!.m,
          `return (async () => {
             const { Downloads } = ChromeUtils.importESModule("resource://gre/modules/Downloads.sys.mjs");
             const list = await (await Downloads.getList(Downloads.ALL)).getAll();
             return list.map((d) => ({ done: d.succeeded, size: d.target.size }));
           })();`,
        ),
      (v) => v.length > 0 && v.every((x) => x.done),
      30,
    ).catch((e) => String(e));
    d[name] = got;
    if (
      !Array.isArray(got) || got.length !== 1 || !got[0].done ||
      got[0].size !== CHUNK * CHUNKS
    ) {
      f.push(finding(
        "link-start",
        `${name}: the download did not complete`,
        JSON.stringify(got),
        "blocks daily use",
        "hune/chrome/modules/HuneLinkStart.sys.mjs",
      ));
    }
    await sleep(2000);
  };
  /** What a second launch does: Hune's command-line handler, then the
   * browser's own way of opening an external link. */
  const openRunning = (url: string) =>
    chrome(
      s!.m,
      `const args = ["-url", "${url}"];
       try {
         ChromeUtils.importESModule("resource://hune-modules/HuneLinkStart.sys.mjs")
           .onLinkCommandLine({ length: args.length, getArgument: (i) => args[i],
             state: Ci.nsICommandLine.STATE_REMOTE_AUTO });
       } catch (e) { /* a build without the fix */ }
       window.browserDOMWindow.openURI(Services.io.newURI(args[1]), null,
         Ci.nsIBrowserDOMWindow.OPEN_NEWTAB, Ci.nsIBrowserDOMWindow.OPEN_EXTERNAL,
         Services.scriptSecurityManager.getSystemPrincipal());`,
    );
  const onlyNewTab = () =>
    chrome(
      s!.m,
      `const old = [...gBrowser.tabs];
       gBrowser.selectedTab = gBrowser.addTrustedTab("about:newtab");
       for (const t of old) gBrowser.removeTab(t);`,
    );
  try {
    await launch();
    await expect("first start", ["about:newtab"]);
    await stop();

    await launch();
    await expect("start with no link", ["about:newtab"]);
    await stop();

    let m = await launch(["-url", at("one")]);
    await expect("link after everything was closed", [at("one")]);
    await onlyNewTab();
    await sleep(2000);
    await stop();

    // A link that is only a download, at start, then the next link.
    await launch(["-url", at("start.zip")]);
    await downloaded("download at start");
    await expectKept("after a download at start");
    await stop();
    m = await launch(["-url", at("after")]);
    const after = await chrome<string[]>(m, TABS);
    d["link after a download"] = after;
    if (after.some((u) => u !== at("after") && u !== "about:blank")) {
      f.push(finding(
        "link-start",
        "link after a download: a New Tab is left",
        JSON.stringify(after),
        "visible bug",
        "hune/chrome/modules/HuneLinkStart.sys.mjs",
      ));
    }
    await onlyNewTab();
    await sleep(2000);

    // Running, with one empty tab in the window.
    await onlyNewTab();
    await sleep(2000);
    await openRunning(at("running.zip"));
    await downloaded("download into an empty window");
    await expectKept("after a download into an empty window");
    await onlyNewTab();
    await sleep(2000);
    await openRunning(at("two"));
    await expect("link into an empty window", [at("two")]);

    await chrome(
      m,
      `gBrowser.pinTab(gBrowser.addTrustedTab("${at("pinned")}"));
       gBrowser.addTrustedTab("about:newtab");`,
    );
    await sleep(3000);
    await stop();

    m = await launch(["-url", at("three")]);
    await expect("link beside real and pinned tabs", [
      "about:newtab",
      at("two"),
      at("three"),
      `pinned:${at("pinned")}`,
    ]);
    await stop();
  } finally {
    if (s) await quit(s);
    await server.shutdown();
    await Deno.remove(downloads, { recursive: true }).catch(() => {});
  }
}

export async function checkSettingsSpaces(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, { prefs: PREFS });
  const { m } = s;
  try {
    await sleep(3000);
    await chrome(
      m,
      `gBrowser.selectedTab = gBrowser.addTrustedTab("about:settings#tabs");`,
    );
    const seen = await poll(
      () =>
        chrome<{ listed: string[]; spaces: string[] }>(
          m,
          `const store = JSON.parse(Services.prefs.getStringPref("hune.workspaces.v4.store", "{}"));
           const doc = gBrowser.selectedBrowser.contentWindow?.document;
           return {
             listed: [...doc?.querySelectorAll(".space-name") ?? []].map((e) => e.textContent),
             spaces: (store.data ?? []).map(([, space]) => space.name),
           };`,
        ),
      (v) => v.listed.length > 0,
      10,
    ).catch(() => ({ listed: [], spaces: [] }));
    d.seen = seen;
    // Pictures for the pull request, day and night.
    const shots = path.join(OUT, "shots", "settings-spaces");
    Deno.mkdirSync(shots, { recursive: true });
    for (const mode of ["day", "night"]) {
      await chrome(
        m,
        `Services.prefs.setStringPref("hune.theme.mode", "${mode}");
         gBrowser.selectedBrowser.contentWindow.document
           .querySelector(".space-name")?.scrollIntoView({ block: "center" });`,
      );
      await sleep(1500);
      await Deno.writeFile(
        path.join(shots, `${mode}.png`),
        await m.takeScreenshot({ full: false }),
      );
    }
    if (
      !seen.listed.length ||
      JSON.stringify(seen.listed) !== JSON.stringify(seen.spaces)
    ) {
      f.push(finding(
        "settings-spaces",
        "Settings does not list the spaces of the sidebar",
        JSON.stringify(seen),
        "visible bug",
        "hune/chrome/pages/settings.js",
      ));
    }
  } finally {
    await quit(s);
  }
}

/** Ctrl (and Shift, then Tab) pressed as the keyboard sends them; Ctrl held `hold` ms. */
const CTRL_SHIFT_TAB = `
  const [hold] = arguments;
  const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
  if (!tip.beginInputTransactionForTests(window)) return false;
  const key = (name, code, keyCode) => new KeyboardEvent("", { key: name, code, keyCode });
  const ctrl = key("Control", "ControlLeft", KeyboardEvent.DOM_VK_CONTROL);
  const shift = key("Shift", "ShiftLeft", KeyboardEvent.DOM_VK_SHIFT);
  const tab = key("Tab", "Tab", KeyboardEvent.DOM_VK_TAB);
  tip.keydown(ctrl); tip.keydown(shift); tip.keydown(tab); tip.keyup(tab); tip.keyup(shift);
  return new Promise((res) => setTimeout(() => {
    const open = ctrlTab.panel.state === "open";
    const picked = ctrlTab.isOpen ? ctrlTab.selected?._tab?.label : null;
    res({ open, picked, tip: (tip.keyup(ctrl), true) });
  }, hold));
`;

/**
 * #424: Ctrl+Shift+Tab with the switcher closed opens it on the previous tab
 * (the least recently used one), a quick press switches with no panel, and
 * with the previews off the tab strip goes back one tab.
 */
export async function checkShiftTab(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, { prefs: PREFS });
  const m = s.m;
  try {
    await sleep(2000);
    // Four tabs, used in the order a, b, c, d: d is current, a the oldest.
    await chrome(
      m,
      `const made = ["a", "b", "c", "d"].map((n) => gBrowser.addTrustedTab("data:text/html,<title>" + n + "</title>" + n));
       for (const t of [...gBrowser.tabs]) if (!made.includes(t)) gBrowser.removeTab(t);
       return (async () => {
         for (const t of made) { gBrowser.selectedTab = t; await new Promise((r) => setTimeout(r, 400)); }
         return true;
       })();`,
    );
    const run = async (name: string, hold: number) => {
      await m.setContext("chrome");
      const seen = await m.executeScript(CTRL_SHIFT_TAB, [hold]) as {
        open: boolean;
        picked: string | null;
      };
      await sleep(800);
      const tab = await chrome<string>(
        m,
        `return gBrowser.selectedTab.label;`,
      );
      return d[name] = { ...seen, tab };
    };
    const check = (name: string, ok: boolean) => {
      if (ok) return;
      f.push(finding(
        "shift-tab",
        name,
        JSON.stringify(d),
        "visible bug",
        "browser-features/chrome/common/hune-tabs/ctrltab.ts",
      ));
    };
    const held = await run("held", 700);
    check(
      "held, the switcher does not open on the oldest tab",
      held.open && held.picked === "a" && held.tab === "a",
    );
    // Now a, then d, c, b.
    const quick = await run("quick", 0);
    check(
      "a quick press does not switch to the oldest tab with no panel",
      !quick.open && quick.tab === "b",
    );
    await chrome(
      m,
      `Services.prefs.setBoolPref("browser.ctrlTab.sortByRecentlyUsed", false);
       gBrowser.selectedTab = gBrowser.tabs[2];`,
    );
    await sleep(800);
    const off = await run("previews off", 0);
    check(
      "previews off, the tab strip does not go back one tab",
      off.tab === "b",
    );
  } finally {
    await quit(s);
  }
}

/**
 * #424: the command palette in Arabic has no English line left, day and
 * night, the address on top and in the sidebar.
 */
export async function checkPaletteLanguage(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, {
    prefs: { ...PREFS, "intl.locale.requested": "ar" },
  });
  const m = s.m;
  const shots = path.join(OUT, "shots", "palette-ar");
  Deno.mkdirSync(shots, { recursive: true });
  try {
    await sleep(3000);
    for (const position of ["top", "sidebar"]) {
      for (const mode of ["day", "night"]) {
        await chrome(
          m,
          `Services.prefs.setStringPref("hune.urlbar.position", "${position}");
           Services.prefs.setStringPref("hune.theme.mode", "${mode}");
           if (!document.getElementById("command-palette-overlay")) window.dispatchEvent(new Event("floorp-command-palette-toggle"));`,
        );
        await sleep(2000);
        const lines = await chrome<string[]>(
          m,
          `const o = document.getElementById("command-palette-overlay");
           if (!o) return [];
           return [o.querySelector("input")?.placeholder ?? "", ...[...o.querySelectorAll(".command-palette-item, [class*=category]")].map((e) => e.textContent.trim())];`,
        );
        d[`${position} ${mode}`] = lines.slice(0, 40);
        await Deno.writeFile(
          path.join(shots, `${position}-${mode}.png`),
          await m.takeScreenshot({ full: false }),
        );
        // Latin letters and no Arabic one: a line left in English. "Hune" is
        // the name.
        const english = lines.filter((l) =>
          l !== "Hune" && /[A-Za-z]/.test(l) && !/[\u0600-\u06FF]/.test(l)
        );
        if (!lines.length || english.length) {
          f.push(finding(
            "palette-language",
            `${position} ${mode}: the palette has lines with no Arabic`,
            JSON.stringify(english),
            "visible bug",
            "i18n/ar-SA/browser-chrome.json",
          ));
        }
      }
    }
  } finally {
    await quit(s);
  }
}

/** Runs PowerShell on the CI runner's desktop. */
async function desktop(script: string): Promise<void> {
  const out = await new Deno.Command("powershell", {
    args: ["-NoProfile", "-NonInteractive", "-Command", script],
  }).output();
  if (!out.success) throw new Error(new TextDecoder().decode(out.stderr));
}

/** The whole screen: Marionette's screenshot leaves popups out. */
async function screenShot(file: string): Promise<void> {
  await desktop(`
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $v = [System.Windows.Forms.SystemInformation]::VirtualScreen
    $b = New-Object System.Drawing.Bitmap $v.Width, $v.Height
    [System.Drawing.Graphics]::FromImage($b).CopyFromScreen($v.Left, $v.Top, 0, 0, $b.Size)
    $b.Save('${file.replaceAll("'", "''")}')`);
}

/**
 * #434: the palette, the tab menu and the About page (all inherited) in
 * Italian, Arabic and Hindi, with a screenshot of each and nothing cut off.
 */
export async function checkLanguageShots(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const shots = path.join(OUT, "shots", "languages");
  Deno.mkdirSync(shots, { recursive: true });
  // The runner's console would cover the window.
  await desktop("(New-Object -ComObject Shell.Application).MinimizeAll()");
  for (const lang of ["it", "ar", "hi"]) {
    const s = await start(bin, {
      headed: true,
      prefs: { ...PREFS, "intl.locale.requested": lang },
    });
    const m = s.m;
    const cut = async (what: string, roots: string) => {
      const lines = await chrome<string[]>(
        m,
        `return [...document.querySelectorAll(${JSON.stringify(roots)})]
           .filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 1)
           .map((e) => e.textContent.trim().slice(0, 60));`,
      );
      d[`${lang} ${what} cut`] = lines;
      if (lines.length) {
        f.push(finding(
          "language-shots",
          `${lang}: text cut off in the ${what}`,
          JSON.stringify(lines),
          "visible bug",
          "i18n",
        ));
      }
    };
    try {
      await sleep(3000);
      await chrome(
        m,
        `window.dispatchEvent(new Event("floorp-command-palette-toggle"));`,
      );
      await sleep(2000);
      await cut("palette", ".command-palette-item, [class*=category]");
      await screenShot(path.join(shots, `${lang}-palette.png`));
      await chrome(
        m,
        `window.dispatchEvent(new Event("floorp-command-palette-toggle"));
         for (let i = 0; i < 2; i++) {
           gBrowser.addTab("about:blank", { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
         }
         const menu = document.getElementById("tabContextMenu");
         const tab = gBrowser.tabs[0];
         gBrowser.addRangeToMultiSelectedTabs(tab, gBrowser.tabs.at(-1));
         tab.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, button: 2, screenX: window.mozInnerScreenX + 200, screenY: window.mozInnerScreenY + 100 }));
         if (menu.state === "closed") menu.openPopupAtScreen(window.mozInnerScreenX + 200, window.mozInnerScreenY + 100, true);`,
      );
      await sleep(2000);
      await screenShot(path.join(shots, `${lang}-menu.png`));
      if (lang !== "it") {
        // #441: a line with Latin letters and none of the language's own
        // script stayed in English; names apart.
        const lines = await chrome<string[]>(
          m,
          `return [...document.querySelectorAll("#tabContextMenu > menuitem, #tabContextMenu > menu")]
             .filter((e) => e.getBoundingClientRect().height)
             .map((e) => e.getAttribute("label") ?? "");`,
        );
        d[`${lang} menu lines`] = lines;
        const own = lang === "hi" ? /[\u0900-\u097F]/ : /[\u0600-\u06FF]/;
        const english = lines.filter((l) =>
          /[A-Za-z]/.test(l.replace(/Hune/g, "")) && !own.test(l)
        );
        if (!lines.length || english.length) {
          f.push(finding(
            "language-shots",
            `${lang}: the tab menu has lines in English`,
            JSON.stringify(english),
            "visible bug",
            "i18n",
          ));
        }
      }
      if (lang !== "it") {
        // Lines the default menu does not show (another setting, a split
        // view, a folder): asked from the engine's own messages.
        const rare = await chrome<string[]>(
          m,
          `const l10n = new Localization(["browser/tabContextMenu.ftl", "browser/tabbrowser.ftl"], true);
           const ids = ["tab-context-move-tabs3", "tab-context-open-in-container",
             "tab-context-add-tab-to-group", "tab-context-add-tab-to-group-new-group",
             "tab-context-add-tab-to-group-closed-groups",
             "tab-context-add-split-view-to-group", "tab-context-separate-split-view-alt"];
           return l10n.formatMessagesSync(ids.map((id) => ({ id, args: { tabCount: 3 } })))
             .map((msg, i) => msg?.attributes?.find((a) => a.name === "label")?.value ?? ids[i]);`,
        );
        d[`${lang} rare menu lines`] = rare;
        const own = lang === "hi" ? /[\u0900-\u097F]/ : /[\u0600-\u06FF]/;
        const english = rare.filter((l) => !own.test(l));
        if (english.length) {
          f.push(finding(
            "language-shots",
            `${lang}: tab menu messages in English`,
            JSON.stringify(english),
            "visible bug",
            "i18n",
          ));
        }
      }
      if (lang === "ar") {
        // The same menu with every entry switched on in Settings > Menus.
        await chrome(
          m,
          `const menu = document.getElementById("tabContextMenu");
           menu.hidePopup();
           Services.prefs.setStringPref("hune.menus.hidden", "");
           menu.openPopupAtScreen(window.mozInnerScreenX + 200, window.mozInnerScreenY + 60, true);`,
        );
        await sleep(2000);
        await screenShot(path.join(shots, `${lang}-menu-all.png`));
      }
      await chrome(
        m,
        `document.getElementById("tabContextMenu").hidePopup();
         gBrowser.selectedTab = gBrowser.addTab("chrome://noraneko-pages-aboutdialog/content/aboutDialog.html", { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });`,
      );
      await sleep(3000);
      await screenShot(path.join(shots, `${lang}-about.png`));
    } finally {
      await quit(s);
    }
  }
}
