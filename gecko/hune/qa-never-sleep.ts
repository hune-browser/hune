// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts for "Never sleep" (#223). A tab and a folder are
// marked from their real context menus (checked state read back), the delay
// is one minute and every background tab was last used five minutes ago: the
// unmarked tab must go to sleep, the marked tab, the marked folder's tab and
// a tab added to that folder afterwards must stay loaded. Then the same
// profile again: both marks, and the checked menu entry, are still there.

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

const PREFS = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "hune.theme.mode": "day",
  "browser.startup.page": 3,
  "hune.tabs.autoUnload": JSON.stringify({
    enabled: true,
    minInactiveMinutes: 1,
    excludePatterns: [],
  }),
};

async function chrome<T>(
  m: MarionetteClient,
  script: string,
  args: unknown[] = [],
): Promise<T> {
  await m.setContext("chrome");
  return await m.executeScript(script, args) as T;
}

/** A real right click on a tab's row, then the "Never sleep" entry's state. */
const TAB_MENU = `
  const wait = (t) => new Promise((r) => setTimeout(r, t));
  const menu = document.getElementById("tabContextMenu");
  const rightClick = async (tab) => {
    tab.scrollIntoView?.({ block: "nearest" });
    await wait(200);
    const r = tab.getBoundingClientRect();
    const x = r.left + Math.min(r.width / 2, 40), y = r.top + r.height / 2;
    const shown = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
    const send = (type, buttons) =>
      window.synthesizeMouseEvent(type, x, y, { button: 2, buttons, clickCount: 1 },
        { toWindow: true, isAsyncEnabled: false });
    send("mousedown", 2);
    send("contextmenu", 2);
    send("mouseup", 0);
    await Promise.race([shown, wait(3000)]);
  };
  const readTabEntry = () => {
    const item = document.getElementById("hune-tab-never-sleep");
    return { item: !!item, hidden: item?.hidden ?? null,
      label: item?.getAttribute("label") ?? null,
      checked: item?.getAttribute("checked") ?? null,
      has: item?.hasAttribute("checked") ?? null };
  };
`;

/** The tab menu on one tab: before the click, the click, after. */
const TOGGLE_TAB = `return (async () => {
  ${TAB_MENU}
  const tab = window.__neverSleep[arguments[0]];
  await rightClick(tab);
  const before = readTabEntry();
  document.getElementById("hune-tab-never-sleep")?.doCommand();
  menu.hidePopup();
  await wait(300);
  await rightClick(tab);
  const after = readTabEntry();
  menu.hidePopup();
  return { before, after, attr: tab.getAttribute("hune-never-sleep") };
})();`;

/** The folder's own menu, as qa-folders.ts opens it. */
const FOLDER_MENU = `
  const wait = (t) => new Promise((r) => setTimeout(r, t));
  const menu = document.getElementById("hune-folder-menu");
  const openFolderMenu = async (g) => {
    const shown = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
    g.labelElement.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true,
      screenX: window.screenX + 100, screenY: window.screenY + 200 }));
    await Promise.race([shown, wait(3000)]);
  };
  const readFolderEntry = () => {
    const item = document.getElementById("hune-folder-never-sleep");
    return { item: !!item, label: item?.getAttribute("label") ?? null,
      checked: item?.getAttribute("checked") ?? null,
      has: item?.hasAttribute("checked") ?? null };
  };
`;

/** Day and night, the two menus open on a marked tab and folder, and the
 * sidebar with its dots: pictures for the pull request, never a check. */
async function pictures(m: MarionetteClient): Promise<void> {
  const dir = path.join(OUT, "shots", "never-sleep");
  Deno.mkdirSync(dir, { recursive: true });
  const still = async (name: string) => {
    try {
      await Deno.writeFile(
        path.join(dir, `${name}.png`),
        await m.takeScreenshot({ full: false }),
      );
    } catch { /* evidence, not a check */ }
  };
  for (const mode of ["day", "night"]) {
    try {
      await chrome(
        m,
        `Services.prefs.setStringPref("hune.theme.mode", arguments[0]);`,
        [mode],
      );
      await sleep(1500);
      await still(`sidebar-${mode}`);
      await chrome(
        m,
        `return (async () => {
           ${TAB_MENU}
           gBrowser.selectedTab = window.__neverSleep.marked;
           await wait(400);
           await rightClick(window.__neverSleep.marked);
         })();`,
      );
      await sleep(500);
      await still(`tab-menu-${mode}`);
      await chrome(m, `document.getElementById("tabContextMenu").hidePopup();`);
      await chrome(
        m,
        `return (async () => {
           ${FOLDER_MENU}
           await openFolderMenu(gBrowser.getAllTabGroups().find((x) => x.label === "Awake"));
         })();`,
      );
      await sleep(500);
      await still(`folder-menu-${mode}`);
      await chrome(
        m,
        `document.getElementById("hune-folder-menu").hidePopup();`,
      );
    } catch { /* evidence, not a check */ }
  }
  try {
    await chrome(m, `Services.prefs.setStringPref("hune.theme.mode", "day");`);
  } catch { /* the check goes on */ }
}

export async function checkNeverSleep(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    (req) =>
      new Response(
        `<!doctype html><title>qa ${
          new URL(req.url).pathname
        }</title><p>never sleep qa</p>`,
        { headers: { "content-type": "text/html" } },
      ),
  );
  const base = `http://127.0.0.1:${server.addr.port}`;
  const fail = (what: string, got: unknown) =>
    f.push(finding("never-sleep", what, JSON.stringify(got), "visible bug"));
  let s: Session = await start(bin, { prefs: PREFS });
  let m = s.m;
  const profile = s.profile;
  try {
    await sleep(3000);
    // One tab per script, each inside Marionette's 30 s read timeout.
    for (const name of ["plain", "marked", "inFolder", "front"]) {
      await chrome(
        m,
        `return (async () => {
           const [u, name] = arguments;
           const t = gBrowser.addTrustedTab(u);
           gBrowser.selectedTab = t;
           (window.__neverSleep ??= {})[name] = t;
           for (let i = 0; i < 60 && t.linkedBrowser.currentURI.spec !== u; i++)
             await new Promise((r) => setTimeout(r, 250));
           await new Promise((r) => setTimeout(r, 500));
         })();`,
        [`${base}/${name}`, name],
      );
    }

    // The tab's own mark, from its menu.
    const tabMenu = await chrome<
      {
        before: Record<string, unknown>;
        after: Record<string, unknown>;
        attr: string | null;
      }
    >(m, TOGGLE_TAB, ["marked"]);
    d.tabMenu = tabMenu;
    if (!tabMenu.before.item || tabMenu.before.hidden) {
      fail('the tab menu has no "Never sleep"', tabMenu);
    } else {
      if (
        tabMenu.before.checked === "true" || tabMenu.before.has !== false
      ) {
        fail('"Never sleep" is checked before any click', tabMenu);
      }
      if (
        tabMenu.after.checked !== "true" || tabMenu.attr !== "true"
      ) {
        fail('the tab menu does not show "Never sleep" as checked', tabMenu);
      }
    }

    // The folder's mark, from the folder's menu; a tab added afterwards.
    const folder = await chrome<
      {
        before: Record<string, unknown>;
        after: Record<string, unknown>;
        attr: string | null;
        pref: string;
      }
    >(
      m,
      `return (async () => {
         ${FOLDER_MENU}
         const g = gBrowser.addTabGroup([window.__neverSleep.inFolder], { label: "Awake" });
         await wait(1500);
         await openFolderMenu(g);
         const before = readFolderEntry();
         document.getElementById("hune-folder-never-sleep")?.doCommand();
         menu.hidePopup();
         await wait(600);
         await openFolderMenu(g);
         const after = readFolderEntry();
         menu.hidePopup();
         const later = gBrowser.addTrustedTab(arguments[0] + "/later", { inBackground: true });
         g.addTabs([later]);
         window.__neverSleep.later = later;
         await wait(1500);
         return { before, after, attr: g.getAttribute("hune-never-sleep"),
           pref: Services.prefs.getStringPref("hune.tabs.awakeFolders", "") };
       })();`,
      [base],
    );
    d.folder = folder;
    if (!folder.before.item) {
      fail('the folder menu has no "Never sleep"', folder);
    } else if (
      folder.before.checked === "true" || folder.before.has !== false ||
      folder.after.checked !== "true" || folder.attr !== "true"
    ) {
      fail('the folder menu does not show "Never sleep" as checked', folder);
    }

    await pictures(m);

    // Every background tab was last used five minutes ago; the front tab
    // stays in front.
    await chrome(
      m,
      `return (async () => {
         const q = window.__neverSleep;
         gBrowser.selectedTab = q.front;
         await new Promise((r) => setTimeout(r, 500));
         for (const n of ["plain", "marked", "inFolder", "later"])
           q[n]._lastAccessed = Date.now() - 5 * 60000;
       })();`,
    );
    const state = () =>
      chrome<Record<string, boolean>>(
        m,
        `const q = window.__neverSleep;
         return Object.fromEntries(Object.keys(q).map((n) => [n, q[n].hasAttribute("pending")]));`,
      );
    d.before = await state();
    // The timer ticks every 30 s: three ticks.
    const after = await poll(state, (v) => v.plain, 100);
    await sleep(2000);
    d.after = await state();
    if (!after.plain) {
      fail(
        "the unmarked tab did not go to sleep: the check proves nothing",
        after,
      );
    }
    const end = d.after as Record<string, boolean>;
    for (
      const [name, what] of [
        ["marked", "a tab marked Never sleep"],
        ["inFolder", "a tab of a folder marked Never sleep"],
        ["later", "a tab added to a folder marked Never sleep"],
        ["front", "the tab in front"],
      ] as const
    ) {
      if (end[name]) fail(`${what} went to sleep`, end);
    }

    // A tab moved out of the marked folder loses the mark it took from it.
    const moved = await chrome<{
      inFolder: boolean;
      attr: string | null;
      undiscardable: boolean | null;
      excluded: string | null;
    }>(
      m,
      `return (async () => {
         const t = window.__neverSleep.later;
         gBrowser.ungroupTab(t);
         await new Promise((r) => setTimeout(r, 1200));
         return { inFolder: !!t.group, attr: t.getAttribute("hune-never-sleep"),
           undiscardable: t.undiscardable ?? null,
           excluded: t.getAttribute("floorp-auto-unload-excluded") };
       })();`,
    );
    d.movedOut = moved;
    if (moved.inFolder || moved.attr !== null || moved.undiscardable) {
      fail("a tab moved out of a Never sleep folder keeps its mark", moved);
    }

    // Deleting the folder and undoing brings it back with its mark.
    const undone = await chrome<{
      toast: boolean;
      back: boolean;
      attr: string | null;
      inPref: boolean;
    }>(
      m,
      `return (async () => {
         ${FOLDER_MENU}
         Services.prefs.setBoolPref("hune.tabs.undoClose", true);
         const g = gBrowser.getAllTabGroups().find((x) => x.label === "Awake");
         await openFolderMenu(g);
         document.getElementById("hune-folder-delete")?.doCommand();
         menu.hidePopup();
         await wait(1200);
         const toast = [...document.querySelectorAll("#hune-undo-toast")]
           .find((e) => e.getBoundingClientRect().width > 0);
         toast?.querySelector(".hune-undo-button")?.click();
         await wait(2000);
         const back = gBrowser.getAllTabGroups().find((x) => x.label === "Awake");
         const ids = JSON.parse(Services.prefs.getStringPref("hune.tabs.awakeFolders", "[]"));
         return { toast: !!toast, back: !!back, attr: back?.getAttribute("hune-never-sleep") ?? null,
           inPref: !!back && ids.includes(back.id) };
       })();`,
    );
    d.undone = undone;
    if (!undone.toast || !undone.back) {
      fail("deleting a folder and undoing does not bring it back", undone);
    } else if (undone.attr !== "true" || !undone.inPref) {
      fail("a folder brought back by undo lost its Never sleep mark", undone);
    }

    // What the session holds of the marked tab (evidence for a failure).
    d.savedState = await chrome<string>(
      m,
      `return (async () => {
         try { await SessionStore.flushAllWindowsAsync?.(); } catch (e) {}
         const t = window.__neverSleep.marked;
         return JSON.stringify({ attr: t.getAttribute("hune-never-sleep"),
           state: JSON.parse(SessionStore.getTabState(t)).extData ?? null });
       })();`,
    ).catch((e) => String(e));
    await sleep(3000);
  } finally {
    await quit(s);
  }

  // The same profile again: both marks are back, the entries are checked.
  s = await start(bin, { profile, prefs: PREFS });
  m = s.m;
  try {
    await sleep(4000);
    const back = await poll(
      () =>
        chrome<{ tab: boolean; folder: boolean; entry: string | null }>(
          m,
          `return (async () => {
             ${TAB_MENU}
             const tab = gBrowser.tabs.find((t) => t.linkedBrowser?.currentURI?.spec.endsWith("/marked")
               || t.getAttribute("hune-never-sleep") === "true");
             const g = gBrowser.getAllTabGroups().find((x) => x.label === "Awake");
             let entry = null;
             if (tab) {
               gBrowser.selectedTab = tab;
               await wait(500);
               await rightClick(tab);
               entry = readTabEntry().checked;
               menu.hidePopup();
             }
             return { tab: tab?.getAttribute("hune-never-sleep") === "true",
               folder: g?.getAttribute("hune-never-sleep") === "true", entry };
           })();`,
        ),
      (v) => !!v && v.tab && v.folder,
      20,
    );
    d.afterRestart = back;
    d.restoredTabs = await chrome<unknown>(
      m,
      `return gBrowser.tabs.map((t) => ({ url: t.linkedBrowser?.currentURI?.spec,
         pending: t.hasAttribute("pending"), attr: t.getAttribute("hune-never-sleep"),
         state: (() => { try { return JSON.parse(SessionStore.getTabState(t)).extData ?? null; } catch (e) { return String(e); } })() }));`,
    ).catch((e) => String(e));
    if (!back?.tab) {
      fail("the tab's Never sleep mark is gone after a restart", back);
    }
    if (!back?.folder) {
      fail("the folder's Never sleep mark is gone after a restart", back);
    }
    if (back?.tab && back.entry !== "true") {
      fail("the menu does not show the restored mark as checked", back);
    }
  } finally {
    await quit(s);
    await server.shutdown();
  }
}

const RING_SETUP = `
  const t1 = gBrowser.addTrustedTab("data:text/html,<title>Marked</title>x");
  t1.setAttribute("hune-never-sleep", "");
  window.__ring = t1;
  gBrowser.selectedTab = t1;
  document.getElementById("hune-layout-compact-icons").doCommand();
  return true;`;

/** The ring around the dot and the selected row's pill, in 8-bit RGB, next to the dot. */
const RING_PIXELS = `
  const t = window.__ring;
  const r = t.querySelector(".tab-icon-stack").getBoundingClientRect();
  const d = devicePixelRatio, w = innerWidth, h = innerHeight;
  const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
  c.width = Math.round(w * d); c.height = Math.round(h * d);
  const g = c.getContext("2d"); g.scale(d, d);
  g.drawWindow(window, 0, 0, w, h, "rgb(255,0,255)");
  const at = (x, y) => Array.from(g.getImageData(Math.round(x * d), Math.round(y * d), 1, 1).data.slice(0, 3));
  const cx = r.right - 1, cy = r.bottom - 1;
  const probe = document.documentElement.appendChild(document.createElement("span"));
  // The dot is the focus rings' deeper sunset by day (UX 08-6), violet at night.
  probe.style.color = "var(--focus)";
  const cc = getComputedStyle(probe).color;
  g.clearRect(0, 0, 4, 4); g.fillStyle = cc; g.fillRect(0, 0, 4, 4);
  const want = Array.from(g.getImageData(0, 0, 1, 1).data.slice(0, 3));
  probe.remove();
  return { selected: t.selected, dot: at(cx, cy), want, ring: at(cx, cy + 3.75), ringL: at(cx - 3.75, cy), pill: at(r.left - 4, cy), pillR: at(r.left - 4, cy - 4) };`;

/** The most a ring pixel may differ from the pill beside it (sum of channels). */
export const RING_TOLERANCE = 20;

export function ringFaults(
  p: {
    dot: number[];
    want: number[];
    ring: number[];
    ringL: number[];
    pill: number[];
    pillR: number[];
  },
): string[] {
  const apart = (a: number[], b: number[]) =>
    Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  const out: string[] = [];
  if (apart(p.dot, p.want) > RING_TOLERANCE) {
    out.push(`the dot is ${p.dot}, not the focus colour ${p.want}`);
  }
  if (apart(p.ring, p.pill) > RING_TOLERANCE) {
    out.push(`the ring under the dot ${p.ring} is not the pill ${p.pill}`);
  }
  if (apart(p.ringL, p.pillR) > RING_TOLERANCE) {
    out.push(`the ring beside the dot ${p.ringL} is not the pill ${p.pillR}`);
  }
  return out;
}

/** #251: the dot of a "never sleep" tab sits on the selected row with no box around it, day and night, at 100, 175 and 200 %. */
export async function checkNeverSleepRing(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  for (const theme of ["night", "day"]) {
    for (const scale of ["1", "1.75", "2"]) {
      const s = await start(bin, {
        prefs: {
          ...PREFS,
          "hune.theme.mode": theme,
          "layout.css.devPixelsPerPx": scale,
        },
      });
      try {
        await s.m.setContext("chrome");
        await sleep(3000);
        await s.m.send("WebDriver:SetWindowRect", {
          width: Math.round(1440 / Number(scale)),
          height: Math.round(900 / Number(scale)),
        });
        await s.m.executeScript(RING_SETUP);
        await sleep(2000);
        const px = await s.m.executeScript(RING_PIXELS) as {
          selected: boolean;
          dot: number[];
          want: number[];
          ring: number[];
          ringL: number[];
          pill: number[];
          pillR: number[];
        };
        d[`ring ${theme} ${scale}`] = px;
        try {
          Deno.mkdirSync(path.join(OUT, "shots", "never-sleep"), {
            recursive: true,
          });
          await Deno.writeFile(
            path.join(
              OUT,
              "shots",
              "never-sleep",
              `ring-${theme}-${scale}.png`,
            ),
            await s.m.takeScreenshot({ full: false }),
          );
        } catch { /* a shot is evidence, not the check */ }
        const faults = px.selected
          ? ringFaults(px)
          : ["the tab is not selected"];
        if (faults.length) {
          f.push(finding(
            "never-sleep-ring",
            `${theme}, ${scale}: ${faults.join("; ")}`,
            JSON.stringify(px),
            "visible bug",
            "hune/chrome/theme/sidebar.css",
          ));
        }
      } finally {
        await quit(s);
      }
    }
  }
}
