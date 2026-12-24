// SPDX-License-Identifier: MPL-2.0
//
// The deep sweep (docs/autotest.md, "Deep sweep"; #187, #61): run by hand at
// the end of a version, in shards, on a packaged Hune. A shard is a tour of
// every screen under one configuration (theme, language, scale, address
// bar, sidebar, window size, profile), every entry of every menu, every
// shortcut, or one of the autotest's phases (qa-explore.ts, qa-monkey.ts).
// Each screen is judged by the rules of hune/sweep-rules.ts; the shards'
// findings make one report. It reports and never blocks.
//
//   deno run -A hune/sweep.ts plan [--only tour-*,menus]
//   deno run -A hune/sweep.ts run --shard <name> --bin <Hune folder> --out <dir>
//       [--quiet] [--only <screen>] [--seed N] [--minutes N]
//   deno run -A hune/sweep.ts report --shards <dir> --out <dir> [--planned a,b]

import * as path from "@std/path";
import type { MarionetteClient } from "../tools/src/browser_connector.ts";
import { arg, openTab, ROOT, type Session, start } from "./qa-core.ts";
import { tinyPdf } from "./qa-pages.ts";
import { CLOSE_POPUPS, CONTEXT, POPUPS_OPEN } from "./qa-explore.ts";
import {
  BASE_PREFS,
  chrome,
  close,
  exec,
  KEY,
  keyArgs,
  layoutIssues,
  MOUSE,
  now,
  ping,
  press,
  Recorder,
  sleep,
  withTimeout,
  writePhase,
} from "./autotest-browser.ts";
import { makeFinding, type PhaseResult } from "./autotest-core.ts";
import { decodePng, encodePng, type Image } from "./visual-diff.ts";
import { osScreenshot } from "./visual.ts";
import {
  HUNE_ROUTES,
  SETTINGS_SECTIONS,
} from "../browser-features/chrome/common/hune-pages/url.ts";
import { SHORTCUT_LIST } from "../browser-features/chrome/common/hune-theme/shortcut-list.ts";
import {
  type Box,
  changes,
  COLLECT,
  type Defect,
  judge,
  type Screenful,
  SEEDED,
  USER_CONTENT,
} from "./sweep-rules.ts";
import {
  type Config,
  configLabel,
  configPrefs,
  type Exception,
  merge,
  monkeySeed,
  planShards,
  renderSweep,
  type Shard,
  shard,
  type ShardResult,
  summarize,
} from "./sweep-report.ts";

const flag = (n: string) => Deno.args.includes(n);

// ---------------------------------------------------------------------------
// Local pages, no network

const WORDS =
  "about the wind over the dunes at dusk, light and calm, and a title far too long to ever fit in one line";

export function sitePage(p: string, q: string): string {
  const html = (title: string, body: string, head = "") =>
    `<!doctype html><meta charset=utf-8><title>${title}</title><style>body{font:16px/1.5 system-ui;margin:24px;background:#fff;color:#222}</style>${head}${body}`;
  if (p === "/healthy") {
    return html(
      `${SEEDED} healthy`,
      `<h1>${SEEDED} healthy page</h1><p>${SEEDED} text that is easy to read.</p><button>${SEEDED} button</button>`,
    );
  }
  // One planted defect of each kind: the sweep's own check of its rules.
  if (p === "/defects") {
    return html(
      `${SEEDED} defects`,
      `<div id=cut style="width:80px;overflow:hidden;white-space:nowrap">A sentence that is cut off here</div>
<p id=faint style="color:#ddd">Words too pale to read</p>
<button id=under style="position:absolute;left:40px;top:200px;width:120px;height:32px">Under</button>
<div style="position:absolute;left:30px;top:190px;width:160px;height:60px;background:#fff"></div>
<button id=out style="position:absolute;left:calc(100% - 40px);top:300px;width:120px">Out</button>
<p id=raw>hune-menu-missing-label</p>
<div id=mover style="position:absolute;left:40px;top:400px">Moving words</div>
<script>let n=0;setInterval(()=>{document.getElementById("mover").style.left=(40+(++n%9)*7)+"px"},130)</script>`,
    );
  }
  if (p === "/text") {
    return html(
      `${SEEDED} text`,
      `<p id=plain>${SEEDED} plain words to right click.</p><p><a id=link href="/p/link">${SEEDED} link</a></p>
<p><img id=image width=120 height=80 src="data:image/svg+xml,${
        encodeURIComponent(
          "<svg xmlns='http://www.w3.org/2000/svg' width='120' height='80'><rect width='120' height='80' fill='#c9a27e'/></svg>",
        )
      }"></p><p id=words>${SEEDED} dunes dunes dunes</p><p><input id=field value="${SEEDED} field"></p>${
        "<p>dunes</p>".repeat(60)
      }`,
    );
  }
  return html(
    `${SEEDED} ${p.slice(3) || "page"} ${WORDS}${q}`,
    `<h1>${SEEDED} page ${
      p.slice(3)
    }</h1><p>${SEEDED} ${WORDS}.</p><p>dunes</p>`,
  );
}

function siteServer(pdf: string) {
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    async (req) => {
      const u = new URL(req.url);
      if (u.pathname === "/doc.pdf") {
        return new Response(pdf, {
          headers: { "content-type": "application/pdf" },
        });
      }
      if (u.pathname === "/favicon.ico") {
        return new Response("", { status: 404 });
      }
      if (u.pathname === "/slow") {
        await sleep(8_000);
      }
      return new Response(sitePage(u.pathname, u.search), {
        headers: { "content-type": "text/html" },
      });
    },
  );
  return {
    base: `http://127.0.0.1:${server.addr.port}`,
    close: () => server.shutdown(),
  };
}

// ---------------------------------------------------------------------------
// Sessions

interface Ctx {
  o: { bin: string; out: string; quiet: boolean };
  config: Config;
  base: string;
  s: Session;
  m: MarionetteClient;
}

/** A profile someone has used: history, bookmarks, spaces, folders, tabs. */
const SEED = `
  const [base] = arguments;
  const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
  const long = (i) => "${SEEDED} " + i + " ${WORDS}";
  await PlacesUtils.history.insertMany(Array.from({ length: 200 }, (_, i) => ({
    url: base + "/p/h" + i, title: long(i), visits: [{ date: new Date(Date.now() - i * 3600000) }],
  })));
  const B = PlacesUtils.bookmarks;
  const folder = await B.insert({ parentGuid: B.menuGuid, type: B.TYPE_FOLDER, title: long("folder") });
  for (let i = 0; i < 40; i++) {
    await B.insert({ parentGuid: i < 10 ? B.toolbarGuid : folder.guid, url: base + "/p/b" + i, title: long("b" + i) });
  }
  for (let i = 0; i < 6; i++) {
    const l = Cc["@mozilla.org/login-manager/loginInfo;1"].createInstance(Ci.nsILoginInfo);
    l.init("https://seeded-" + i + ".example", "https://seeded-" + i + ".example", null,
      "seeded-user-with-a-long-address-" + i + "@example.org", "one-long-passphrase-" + i, "", "");
    await Services.logins.addLoginAsync(l);
  }
  const { Downloads } = ChromeUtils.importESModule("resource://gre/modules/Downloads.sys.mjs");
  const list = await Downloads.getList(Downloads.ALL);
  for (const name of ["${SEEDED}-trail-map-with-a-very-long-file-name-that-never-fits.pdf", "${SEEDED}-photos.zip"]) {
    const d = await Downloads.createDownload({ source: "http://127.0.0.1:9/" + name,
      target: PathUtils.join(PathUtils.tempDir, name) });
    await list.add(d);
    try { await d.start(); } catch (_) {}
  }
  return true;
`;

/** A new space through its card, as a user makes one. */
const NEW_SPACE = `
  const [name] = arguments;
  document.getElementById("hune-key-space-new")?.doCommand?.();
  await new Promise((r) => setTimeout(r, 700));
  const card = document.querySelector("form.hsc-card");
  const input = card?.querySelector(".hsc-name");
  if (!input) return false;
  input.value = name;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  card.querySelector(".hsc-ok").click();
  await new Promise((r) => setTimeout(r, 900));
  return true;
`;

const TABS = `
  const [base, loaded] = arguments;
  const open = (u) => gBrowser.addTrustedTab(base + u, { inBackground: true });
  const tabs = Array.from({ length: loaded ? 22 : 3 }, (_, i) => open("/p/t" + i));
  await new Promise((r) => setTimeout(r, loaded ? 4000 : 1500));
  if (loaded) {
    for (const t of tabs.slice(0, 3)) gBrowser.pinTab(t);
    gBrowser.addTabGroup(tabs.slice(3, 7), { label: "${SEEDED} folder with a rather long name", insertBefore: tabs[3] });
    for (const t of tabs.slice(12, 18)) gBrowser.discardBrowser(t);
  } else {
    gBrowser.addTabGroup(tabs.slice(0, 2), { label: "${SEEDED}", insertBefore: tabs[0] });
  }
  gBrowser.selectedTab = tabs[tabs.length - 1];
  await new Promise((r) => setTimeout(r, 800));
  for (const t of gBrowser.tabs) t.setAttribute("data-sweep-base", "");
  return gBrowser.tabs.length;
`;

async function fit(m: MarionetteClient, [w, h]: [number, number]) {
  const [aw, ah] = await chrome<number[]>(
    m,
    "return [screen.availWidth, screen.availHeight];",
  );
  await m.send("WebDriver:SetWindowRect", {
    x: 0,
    y: 0,
    width: Math.min(w, aw),
    height: Math.min(h, ah),
  }).catch(() => {});
}

async function session(
  o: Ctx["o"],
  config: Config,
  base: string,
): Promise<Session> {
  const s = await start(o.bin, {
    prefs: { ...BASE_PREFS, ...configPrefs(config) },
    headed: !o.quiet,
    env: o.quiet
      ? { MOZ_HEADLESS_WIDTH: "2560", MOZ_HEADLESS_HEIGHT: "1440" }
      : {},
  });
  const { m } = s;
  await fit(m, config.size);
  await sleep(1500);
  if (config.profile === "loaded") {
    await chrome(m, SEED, [base]);
    for (const n of ["work and everything about it", "reading"]) {
      await chrome(m, NEW_SPACE, [`${SEEDED} ${n}`]);
    }
    await press(m, "ctrl+1");
    await sleep(900);
  }
  await chrome(m, TABS, [base, config.profile === "loaded"]);
  if (config.sidebar === "icons") {
    await chrome(
      m,
      `await SidebarController.updateUIState({ ...SidebarController.getUIState(), launcherExpanded: false });
       return true;`,
    );
    await sleep(900);
  }
  return s;
}

/** Back to the shard's window: one window, the base tabs, nothing open. */
const RESET = `
  for (const w of Services.wm.getEnumerator(null)) if (w !== window) { try { w.close(); } catch (_) {} }
  window.focus();
  try { if (window.fullScreen) window.fullScreen = false; } catch (_) {}
  try { if (document.documentElement.hasAttribute("customizing")) gCustomizeMode.exit(); } catch (_) {}
  try { gDialogBox.dialog?.close(); } catch (_) {}
  try { gBrowser.getTabDialogBox(gBrowser.selectedBrowser).abortAllDialogs(); } catch (_) {}
  try { gBrowser.activeSplitView?.unsplitTabs(); } catch (_) {}
  try { gBrowser.getCachedFindBar()?.close(); } catch (_) {}
  try { if (SidebarController.isOpen) SidebarController.hide(); } catch (_) {}
  try { gURLBar.view.close(); gURLBar.handleRevert(); gURLBar.blur(); } catch (_) {}
  document.documentElement.removeAttribute("hune-sidebar-peek");
  document.documentElement.removeAttribute("hune-topbar-peek");
  const keep = gBrowser.tabs.filter((t) => t.hasAttribute("data-sweep-base"));
  if (keep.length) {
    if (!keep.includes(gBrowser.selectedTab)) gBrowser.selectedTab = keep[keep.length - 1];
    for (const t of [...gBrowser.tabs]) if (!keep.includes(t)) gBrowser.removeTab(t, { animate: false });
  }
  try { FullZoom.reset(); } catch (_) {}
  return true;
`;

async function reset(c: Ctx): Promise<void> {
  try {
    await press(c.m, "escape");
  } catch { /* a dialog holds the keys */ }
  try {
    await c.m.send("WebDriver:DismissAlert");
  } catch { /* no alert */ }
  await chrome(c.m, CLOSE_POPUPS);
  await chrome(c.m, RESET);
  const handles: string[] = await c.m.send("WebDriver:GetWindowHandles");
  const current = String(
    await chrome(
      c.m,
      "return gBrowser.selectedBrowser.browsingContext?.id ?? '';",
    ),
  );
  await c.m.send("WebDriver:SwitchToWindow", {
    handle: handles.includes(current) ? current : handles[0],
  }).catch(() => {});
  await sleep(300);
}

// ---------------------------------------------------------------------------
// Looking at a screen

async function collect(c: Ctx, scope: Scope): Promise<Screenful> {
  if (scope === "content") {
    await c.m.setContext("content");
    return await exec(c.m, `return (${COLLECT})(window, arguments[0]);`, [
      USER_CONTENT,
    ]);
  }
  const win = scope === "other" ? "window.__sweepOther" : "window";
  return await chrome(c.m, `return (${COLLECT})(${win}, arguments[0]);`, [
    USER_CONTENT,
  ]);
}

interface Shot {
  img: Image;
  /** Image pixels per CSS pixel. */
  scale: number;
  /** Offsets of the interface and of the page in the image, CSS px. */
  chrome: [number, number];
  content: [number, number];
}

async function capture(c: Ctx, other: boolean): Promise<Shot | null> {
  try {
    const g = await chrome<{
      iw: number;
      bx: number;
      by: number;
      popups: number;
      sx: number;
      sy: number;
      mx: number;
      my: number;
      ow: number;
      oh: number;
      dpr: number;
    }>(
      c.m,
      `const b = gBrowser.selectedBrowser.getBoundingClientRect();
       return { iw: window.innerWidth, bx: b.left, by: b.top,
         popups: [...document.querySelectorAll("menupopup, panel")].filter((p) => p.state === "open").length,
         sx: window.screenX, sy: window.screenY, mx: window.mozInnerScreenX, my: window.mozInnerScreenY,
         ow: window.outerWidth, oh: window.outerHeight, dpr: window.devicePixelRatio };`,
    );
    if (other) {
      // Another window's own drawing (its page is left out).
      const data = await chrome<string>(
        c.m,
        `const w = window.__sweepOther;
         const bitmap = await w.browsingContext.currentWindowGlobal.drawSnapshot(null, 1, "rgb(128,128,128)");
         const canvas = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
         canvas.width = bitmap.width; canvas.height = bitmap.height;
         canvas.getContext("2d").drawImage(bitmap, 0, 0);
         return canvas.toDataURL("image/png").split(",")[1];`,
      );
      const img = await decodePng(
        Uint8Array.from(atob(data), (x) => x.charCodeAt(0)),
      );
      return { img, scale: 1, chrome: [0, 0], content: [0, 0] };
    }
    if (g.popups && !c.o.quiet && Deno.build.os === "windows") {
      // Menus are windows of their own: only the screen shows them.
      const file = path.join(c.o.out, "screen.png");
      const ok = await osScreenshot(file, {
        x: g.sx * g.dpr,
        y: g.sy * g.dpr,
        width: g.ow * g.dpr,
        height: g.oh * g.dpr,
      });
      if (ok) {
        const img = await decodePng(Deno.readFileSync(file));
        Deno.removeSync(file);
        const at: [number, number] = [g.mx - g.sx, g.my - g.sy];
        return {
          img,
          scale: g.dpr,
          chrome: at,
          content: [at[0] + g.bx, at[1] + g.by],
        };
      }
    }
    await c.m.setContext("chrome");
    const img = await decodePng(await c.m.takeScreenshot({ full: false }));
    return {
      img,
      scale: img.width / g.iw,
      chrome: [0, 0],
      content: [g.bx, g.by],
    };
  } catch {
    return null;
  }
}

/** Red frames around the elements at fault. */
export function mark(
  img: Image,
  boxes: Box[],
  scale: number,
  at: [number, number],
): void {
  const paint = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
    img.data.set([230, 0, 60, 255], (y * img.width + x) * 4);
  };
  for (const b of boxes) {
    const l = Math.round((b.l + at[0]) * scale) - 2;
    const t = Math.round((b.t + at[1]) * scale) - 2;
    const r = Math.round((b.r + at[0]) * scale) + 1;
    const bottom = Math.round((b.b + at[1]) * scale) + 1;
    for (let k = 0; k < 2; k++) {
      for (let x = l; x <= r; x++) {
        paint(x, t + k);
        paint(x, bottom - k);
      }
      for (let y = t; y <= bottom; y++) {
        paint(l + k, y);
        paint(r - k, y);
      }
    }
  }
}

type Scope = "chrome" | "content" | "other";

interface Screen {
  name: string;
  open?: (c: Ctx) => Promise<unknown>;
  scope?: Scope[];
  settle?: number;
  /** Judged without the layout rules of the main window (another window). */
  layout?: boolean;
}

const fileName = (s: string) => s.replace(/[^a-z0-9._-]+/gi, "-");

/** Three looks at the screen, the rules, a marked screenshot of what broke. */
async function judgeScreen(
  c: Ctx,
  rec: Recorder,
  screen: Screen,
): Promise<Defect[]> {
  const scopes = screen.scope ?? ["chrome"];
  const samples = new Map<Scope, Screenful[]>(scopes.map((s) => [s, []]));
  for (let k = 0; k < 3; k++) {
    if (k) await sleep(450);
    for (const scope of scopes) {
      samples.get(scope)!.push(await collect(c, scope));
    }
  }
  const shot = await capture(c, scopes.includes("other"));
  const found: { d: Defect; scope: Scope }[] = [];
  for (const scope of scopes) {
    const pixels = shot
      ? {
        img: shot.img,
        scale: shot.scale,
        dx: (scope === "content" ? shot.content : shot.chrome)[0],
        dy: (scope === "content" ? shot.content : shot.chrome)[1],
      }
      : undefined;
    for (
      const d of judge(samples.get(scope)!, { lang: c.config.lang, pixels })
    ) found.push({ d, scope });
  }
  const before = rec.findings.length;
  const file = path.join(c.o.out, "shots", `${fileName(screen.name)}.png`);
  for (const { d } of found) {
    rec.add(d.rule, d.what, d.severity, {
      action: screen.name,
      error: d.detail,
      screenshot: file,
      where: configLabel(c.config),
    });
  }
  if (screen.layout !== false && !scopes.includes("other")) {
    for (const issue of await layoutIssues(c.m)) {
      rec.add("layout", issue, "visible bug", {
        action: screen.name,
        screenshot: file,
        where: configLabel(c.config),
      });
    }
  }
  console.log(
    `[sweep] ${screen.name}: ${
      scopes.map((s) => `${samples.get(s)!.at(-1)!.items.length} ${s}`).join(
        ", ",
      )
    } element(s)`,
  );
  // Every screen is kept, to be looked at; the report takes the marked ones.
  if (shot) {
    for (const scope of rec.findings.length > before ? scopes : []) {
      const boxes = found.filter((f) => f.scope === scope && f.d.box).map((f) =>
        f.d.box!
      );
      mark(
        shot.img,
        boxes,
        shot.scale,
        scope === "content" ? shot.content : shot.chrome,
      );
    }
    Deno.mkdirSync(path.dirname(file), { recursive: true });
    Deno.writeFileSync(file, await encodePng(shot.img));
  }
  return found.map((f) => f.d);
}

// ---------------------------------------------------------------------------
// Ways into each screen

/** Right click on an element of the window; the popup that opened. */
async function context(
  c: Ctx,
  selector: string,
  where = "center",
): Promise<string | null> {
  const before: string[] = await chrome(c.m, POPUPS_OPEN);
  for (const how of ["native", "dom"]) {
    const sent: string = await chrome(c.m, CONTEXT, [selector, where, how]);
    if (["missing", "hidden", "no empty spot"].includes(sent)) return null;
    for (let i = 0; i < 8; i++) {
      await sleep(150);
      const open: string[] = await chrome(c.m, POPUPS_OPEN);
      const fresh = open.find((p) => !before.includes(p));
      if (fresh) return fresh;
    }
  }
  return null;
}

/** Window coordinates of the centre of an element of the page. */
async function pagePoint(
  c: Ctx,
  selector: string,
): Promise<[number, number]> {
  await c.m.setContext("content");
  const [x, y] = await exec<number[]>(
    c.m,
    `const r = document.querySelector(arguments[0]).getBoundingClientRect();
     return [r.left + Math.min(r.width / 2, 40), r.top + r.height / 2];`,
    [selector],
  );
  const [bx, by] = await chrome<number[]>(
    c.m,
    "const r = gBrowser.selectedBrowser.getBoundingClientRect(); return [r.left, r.top];",
  );
  return [bx + x, by + y];
}

const CLICK_AT = MOUSE + `
  const [x, y, button, modifiers] = arguments;
  const send = (type) => window.synthesizeMouseEvent(type, x, y,
    { button, buttons: button === 2 ? 2 : 1, clickCount: 1, modifiers }, { toWindow: true, isAsyncEnabled: false });
  send("mousedown");
  if (button === 2) send("contextmenu");
  send("mouseup");
  return true;
`;

async function textPage(c: Ctx): Promise<void> {
  await openTab(c.m, `${c.base}/text`);
  await sleep(900);
}

async function pageMenu(c: Ctx, selector: string): Promise<void> {
  await textPage(c);
  if (selector === "#words") {
    await c.m.setContext("content");
    await exec(
      c.m,
      `getSelection().selectAllChildren(document.querySelector("#words")); return true;`,
    );
  }
  const [x, y] = await pagePoint(c, selector);
  await chrome(c.m, CLICK_AT, [x, y, 2, 0]);
  await sleep(900);
}

async function page(c: Ctx, url: string, ready?: string): Promise<void> {
  await openTab(c.m, url);
  for (let i = 0; i < 60; i++) {
    try {
      if (
        await exec(
          c.m,
          ready ?? "return document.readyState === 'complete';",
        )
      ) return;
    } catch { /* navigating */ }
    await sleep(250);
  }
}

const otherWindow = (isPrivate: boolean) => (c: Ctx) =>
  chrome(
    c.m,
    `const w = OpenBrowserWindow({ private: arguments[0] });
     await new Promise((r) => w.addEventListener("load", r, { once: true }));
     await new Promise((r) => setTimeout(r, 2500));
     window.__sweepOther = w;
     return true;`,
    [isPrivate],
  );

const call = (script: string) => (c: Ctx) => chrome(c.m, script);

/** The window's own screens. */
function windowScreens(): Screen[] {
  const peek = `document.documentElement.setAttribute("hune-sidebar-peek", "");
    await new Promise((r) => setTimeout(r, 600));`;
  const inSidebar = (selector: string, where = "center") => async (c: Ctx) => {
    if (c.config.sidebar === "compact") await chrome(c.m, peek);
    await context(c, selector, where);
  };
  return [
    { name: "window" },
    {
      name: "urlbar-results",
      open: call(
        `gURLBar.focus(); gURLBar.search("dune"); return true;`,
      ),
    },
    { name: "launcher", open: (c) => press(c.m, "ctrl+t") },
    { name: "palette", open: (c) => press(c.m, "ctrl+k") },
    {
      name: "ctrl-tab",
      open: call(
        `window.focus();
         const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
         if (!tip.beginInputTransactionForTests(window)) return false;
         const ctrl = new KeyboardEvent("", { key: "Control", code: "ControlLeft", keyCode: KeyboardEvent.DOM_VK_CONTROL });
         const tab = new KeyboardEvent("", { key: "Tab", code: "Tab", keyCode: KeyboardEvent.DOM_VK_TAB });
         tip.keydown(ctrl); tip.keydown(tab); tip.keyup(tab);
         window.__sweepRelease = () => tip.keyup(ctrl);
         return true;`,
      ),
    },
    { name: "app-menu", open: call("PanelUI.show(); return true;") },
    {
      name: "layout-menu",
      open: inSidebar("#vertical-tabs-newtab-button"),
    },
    {
      name: "layout-submenu",
      open: async (c) => {
        await inSidebar("#vertical-tabs-newtab-button")(c);
        await chrome(
          c.m,
          `document.getElementById("hune-layout-sub")?.openMenu(true); return true;`,
        );
      },
    },
    { name: "tab-menu", open: inSidebar(".tabbrowser-tab[selected]") },
    {
      name: "folder-menu",
      open: inSidebar("tab-group .tab-group-label-container"),
    },
    {
      name: "folder-editor",
      open: async (c) => {
        await inSidebar("tab-group .tab-group-label-container")(c);
        await chrome(
          c.m,
          `document.getElementById("hune-folder-edit")?.doCommand();
           document.getElementById("hune-folder-menu")?.hidePopup(); return true;`,
        );
      },
    },
    {
      name: "space-menu",
      open: async (c) => {
        if (c.config.sidebar === "compact") await chrome(c.m, peek);
        await chrome(
          c.m,
          `document.querySelector("#hune-spaces .hune-spaces-name")?.click(); return true;`,
        );
      },
    },
    {
      name: "space-editor",
      open: call(
        `document.querySelector("#hune-spaces .hune-spaces-name")?.click();
         await new Promise((r) => setTimeout(r, 500));
         document.getElementById("hune-spaces-edit")?.doCommand();
         document.getElementById("hune-spaces-menu")?.hidePopup(); return true;`,
      ),
    },
    {
      name: "space-new",
      open: call(
        `document.getElementById("hune-key-space-new")?.doCommand?.(); return true;`,
      ),
    },
    {
      name: "page-menu",
      open: (c) => pageMenu(c, "#plain"),
      scope: ["chrome"],
    },
    { name: "link-menu", open: (c) => pageMenu(c, "#link") },
    { name: "image-menu", open: (c) => pageMenu(c, "#image") },
    { name: "selection-menu", open: (c) => pageMenu(c, "#words") },
    { name: "input-menu", open: (c) => pageMenu(c, "#field") },
    {
      name: "downloads-panel",
      open: call("DownloadsPanel.showPanel(); return true;"),
    },
    {
      name: "site-tools",
      open: async (c) => {
        await textPage(c);
        await chrome(
          c.m,
          `document.getElementById("hune-site-tools-button")?.click(); return true;`,
        );
      },
    },
    {
      name: "find-bar",
      open: async (c) => {
        await textPage(c);
        await press(c.m, "ctrl+f");
      },
    },
    {
      name: "bookmarks-bar",
      open: call(
        `setToolbarVisibility(document.getElementById("PersonalToolbar"), "always", false); return true;`,
      ),
      settle: 2000,
    },
    {
      name: "zoomed",
      open: async (c) => {
        await textPage(c);
        await chrome(c.m, "FullZoom.enlarge(); FullZoom.enlarge(); return 1;");
      },
    },
    {
      name: "split-view",
      open: call(
        `const [a, b] = gBrowser.visibleTabs.filter((t) => !t.pinned && !t.group).slice(-2);
         gBrowser.addTabSplitView([a, b]); gBrowser.selectedTab = a; return true;`,
      ),
      settle: 2500,
    },
    {
      name: "fullscreen",
      open: call("window.fullScreen = true; return true;"),
      settle: 3000,
    },
    {
      name: "compact",
      open: call(
        `Services.prefs.setBoolPref("hune.compact.enabled", true); return true;`,
      ),
      settle: 2000,
    },
    {
      name: "compact-peek",
      open: call(
        `Services.prefs.setBoolPref("hune.compact.enabled", true);
         await new Promise((r) => setTimeout(r, 1200));
         ${peek} return true;`,
      ),
    },
    {
      name: "private-window",
      open: otherWindow(true),
      scope: ["other"],
    },
    { name: "second-window", open: otherWindow(false), scope: ["other"] },
  ];
}

/** Every page Hune shows, its sections and steps. */
async function pageScreens(c: Ctx, pdf: string): Promise<Screen[]> {
  const of = (name: string, url: string, settle?: number): Screen => ({
    name: `page-${name}`,
    open: (x) => page(x, url),
    scope: ["content", "chrome"],
    settle,
  });
  const screens: Screen[] = [];
  for (const [name, r] of Object.entries(HUNE_ROUTES)) {
    // The test page is in test builds only; welcome has its steps below.
    if (name === "test" || name === "welcome") continue;
    if (name === "settings") {
      for (const id of SETTINGS_SECTIONS) {
        screens.push(of(`settings-${id}`, `${r.about}#${id}`, 1500));
      }
      continue;
    }
    screens.push(of(name, r.about));
  }
  await openTab(c.m, "about:welcome");
  await sleep(2000);
  await c.m.setContext("content");
  const steps: string[] = await exec(
    c.m,
    "return [...document.querySelectorAll('.step')].map((s) => s.dataset.step).filter(Boolean);",
  );
  for (const st of steps) {
    screens.push(of(`welcome-${st}`, `about:welcome?step=${st}`, 1500));
  }
  screens.push(
    of("private-new-tab", "about:privatebrowsing"),
    of("neterror", "http://127.0.0.1:9/", 2000),
    of(
      "certerror",
      "about:certerror?e=nssBadCert&u=https%3A//expired.example.org/&c=UTF-8&d=%20",
    ),
    of("pdf", pdf, 2500),
  );
  return screens;
}

/** A few screens at each window size, small to large. */
function sizeScreens(): Screen[] {
  const out: Screen[] = [];
  for (
    const [w, h] of [[500, 500], [800, 600], [1024, 768], [1920, 1080]] as [
      number,
      number,
    ][]
  ) {
    const resize = (x: Ctx) => fit(x.m, [w, h]);
    out.push(
      { name: `size-${w}x${h}-window`, open: resize, settle: 1800 },
      {
        name: `size-${w}x${h}-app-menu`,
        open: async (x) => {
          await resize(x);
          await sleep(900);
          await chrome(x.m, "PanelUI.show(); return true;");
        },
      },
      {
        name: `size-${w}x${h}-settings`,
        open: async (x) => {
          await resize(x);
          await page(x, "about:settings#appearance");
        },
        scope: ["content", "chrome"],
        settle: 1800,
      },
    );
  }
  return out;
}

/** After a screen: its own traces, then the common reset. */
async function leave(c: Ctx, screen: Screen): Promise<void> {
  await chrome(
    c.m,
    `window.__sweepRelease?.(); window.__sweepRelease = null; window.__sweepOther = null;
     try { setToolbarVisibility(document.getElementById("PersonalToolbar"), "never", false); } catch (_) {}
     try { DownloadsPanel.hidePanel(); } catch (_) {}
     return true;`,
  );
  if (screen.name.startsWith("compact")) {
    await chrome(
      c.m,
      `Services.prefs.setBoolPref("hune.compact.enabled", arguments[0]); return true;`,
      [c.config.sidebar === "compact"],
    );
  }
  await reset(c);
  if (screen.name.startsWith("size-")) await fit(c.m, c.config.size);
}

/** The rules on a page with planted defects, and on a healthy one. */
export const PLANTED = [
  "cut-text",
  "contrast",
  "covered",
  "off-window",
  "raw-text",
  "moves",
];

async function selfTest(c: Ctx, rec: Recorder): Promise<void> {
  for (
    const [url, want] of [["/healthy", false], ["/defects", true]] as const
  ) {
    await openTab(c.m, c.base + url);
    await sleep(1200);
    const probe = new Recorder(rec.phase);
    const rules = (await judgeScreen(c, probe, {
      name: `selftest${url.replace("/", "-")}`,
      scope: ["content"],
      layout: false,
    })).map((d) => `${d.rule} (${d.key})`);
    const missed = want
      ? PLANTED.filter((r) => !rules.some((x) => x.startsWith(r + " ")))
      : [];
    if (want ? missed.length : rules.length) {
      rec.add(
        "selftest",
        want
          ? `the rules miss a planted defect: ${missed.join(", ")}`
          : "the rules find a defect on a healthy page",
        "blocks daily use",
        { category: "harness", error: rules.join("; ") },
      );
    }
  }
  await reset(c);
}

// ---------------------------------------------------------------------------
// One shard's frame: session, screens or entries one by one, restarts

interface Run {
  c: Ctx;
  rec: Recorder;
  /** One step, watched: errors, hang, crash, restart. */
  step: (name: string, fn: () => Promise<void>, ms?: number) => Promise<void>;
  restart: () => Promise<void>;
  wanted: (name: string) => boolean;
}

async function framed(
  sh: Shard,
  o: Ctx["o"],
  body: (run: Run, pdf: string) => Promise<void>,
): Promise<void> {
  const t0 = Date.now();
  const site = siteServer(tinyPdf("Seeded"));
  const rec = new Recorder("sweep", { where: configLabel(sh.config) });
  const metrics: Record<string, unknown> = { steps: 0, restarts: 0 };
  const s = await session(o, sh.config, site.base);
  const c: Ctx = { o, config: sh.config, base: site.base, s, m: s.m };
  let exited = false;
  const watch = () => void c.s.child.status.then(() => exited = true);
  watch();
  const save = (unfinished?: string) =>
    writePhase(o.out, {
      phase: "sweep",
      ok: !rec.failed(),
      ...(unfinished ? { skipped: unfinished } : {}),
      seconds: (Date.now() - t0) / 1000,
      findings: rec.findings,
      metrics,
      notes: rec.notes(),
    });
  const restart = async () => {
    metrics.restarts = Number(metrics.restarts) + 1;
    await close(c.s);
    c.s = await session(o, sh.config, site.base);
    c.m = c.s.m;
    exited = false;
    watch();
  };
  const only = arg("--only", "");
  const step: Run["step"] = async (name, fn, ms = 90_000) => {
    let since = Date.now();
    try {
      since = await now(c.m);
    } catch { /* found below */ }
    let problem = "";
    try {
      await withTimeout(fn(), ms, name);
    } catch (e) {
      problem = e instanceof Error ? e.message : String(e);
    }
    metrics.steps = Number(metrics.steps) + 1;
    const stuck = /no answer in|Read timeout/.test(problem);
    if (exited) {
      rec.add("crash", `Hune exited at ${name}`, "blocks daily use", {
        action: name,
      });
      await restart();
    } else if (stuck || !(await ping(c.m))) {
      rec.add("hang", `Hune stopped answering at ${name}`, "blocks daily use", {
        action: name,
        error: problem,
      });
      await restart();
    } else if (problem) {
      rec.add("action", `${name} did not complete`, "visible bug", {
        action: name,
        error: problem,
      });
    }
    await rec.after(c.m, name, since, { layout: false }).catch(() => {});
    console.log(
      `[sweep] ${name}: ${rec.findings.length} finding(s) so far${
        problem ? ` (${problem.split("\n")[0]})` : ""
      }`,
    );
    save("stopped before the end");
  };
  let finished = false;
  try {
    await body({
      c,
      rec,
      step,
      restart,
      wanted: (n) => !only || only.split(";").includes(n),
    }, `${site.base}/doc.pdf`);
    finished = true;
  } finally {
    await close(c.s);
    await site.close();
    save(finished ? undefined : "stopped before the end");
  }
}

async function tour(run: Run, pdf: string): Promise<void> {
  const { c, rec, step, wanted } = run;
  await step("self-test", () => selfTest(c, rec), 120_000);
  let pages: Screen[] = [];
  await step("page-list", async () => {
    pages = await pageScreens(c, pdf);
    await reset(c);
  });
  for (const screen of [...windowScreens(), ...pages, ...sizeScreens()]) {
    if (!wanted(screen.name)) continue;
    await step(screen.name, async () => {
      try {
        await screen.open?.(c);
        await sleep(screen.settle ?? 1200);
        await judgeScreen(c, rec, screen);
      } finally {
        await leave(c, screen);
      }
    });
  }
}

// ---------------------------------------------------------------------------
// Every entry of every menu (#61)

/** Entries never activated, and why. Matched against "menu id label". */
export const MENU_SKIP: [RegExp, string][] = [
  [/quit|exit-?app|appMenu-quit/i, "ends the session (session smoke quits)"],
  [/restart|safemode|safe-mode|troubleshoot/i, "restarts Hune"],
  [
    /save-?(page|as|image|link|video|audio|frame|selection)|context-save|savepage|open-?file/i,
    "opens a native file dialog that blocks automation",
  ],
  [
    /e-?mail|send-?(link|page|tab|image|media|video|audio)|share|sync|fxa|account/i,
    "hands over to another app or an account",
  ],
  [
    /wallpaper|setdesktop|desktop-background|default-?browser/i,
    "changes the computer",
  ],
  [/print/i, "starts the system's print flow"],
];

export function skipReason(menu: string, id: string, label: string): string {
  return MENU_SKIP.find(([re]) => re.test(`${menu} ${id} ${label}`))?.[1] ?? "";
}

interface Entry {
  path: string[];
  id: string;
  label: string;
  disabled: boolean;
  checked: boolean;
}

/** The entries of an open popup, submenus and icon rows included. */
const ENTRIES = `
  const root = document.getElementById(arguments[0]);
  if (!root) return [];
  const shown = (e) => !e.hidden && !e.collapsed && getComputedStyle(e).display !== "none";
  const keyOf = (e) => e.id || e.getAttribute("label") || e.getAttribute("data-l10n-id") || "";
  const out = [];
  const walk = async (box, path, depth) => {
    for (const e of box.children) {
      if (!shown(e)) continue;
      if (e.localName === "menugroup") { await walk(e, path, depth); continue; }
      if (e.localName === "menuitem") {
        out.push({ path: [...path, keyOf(e)], id: e.id, label: e.getAttribute("label") || e.getAttribute("aria-label") || "",
          disabled: e.disabled === true || e.getAttribute("disabled") === "true", checked: e.getAttribute("checked") === "true" });
      } else if (e.localName === "menu" && depth < 2 && e.getAttribute("disabled") !== "true") {
        e.openMenu(true);
        await new Promise((r) => setTimeout(r, 500));
        if (e.menupopup) await walk(e.menupopup, [...path, keyOf(e)], depth + 1);
        e.openMenu(false);
      }
    }
  };
  await walk(root, [], 0);
  return out;
`;

const ACTIVATE = `
  const [popup, path] = arguments;
  let box = document.getElementById(popup);
  const keyOf = (e) => e.id || e.getAttribute("label") || e.getAttribute("data-l10n-id") || "";
  const children = (b) => [...b.children].flatMap((e) => e.localName === "menugroup" ? children(e) : [e]);
  for (let i = 0; i < path.length; i++) {
    const e = children(box).find((x) => keyOf(x) === path[i]);
    if (!e) return "gone";
    if (i < path.length - 1) {
      e.openMenu(true);
      await new Promise((r) => setTimeout(r, 500));
      box = e.menupopup;
    } else {
      e.closest("menupopup").activateItem(e);
    }
  }
  return "";
`;

/** What the window and its page are like: an action that leaves it all did nothing. */
const STATE = `
  const P = Services.prefs;
  const prefs = P.getChildList("").filter((n) => P.prefHasUserValue(n) &&
    !/last|time|stamp|seen|count|uuid|session|migrat|version|telemetry|datareporting|healthreport|^places\\.|idle|cache|update|^gfx|^network|^dom\\.push|startup|^services\\.|^app\\.|^media\\.gmp/i.test(n)).sort()
    .map((n) => { const t = P.getPrefType(n); return n + "=" + (t === P.PREF_BOOL ? P.getBoolPref(n) : t === P.PREF_INT ? P.getIntPref(n) : P.getStringPref(n)); });
  const visible = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
  let clip = "";
  try {
    const t = Cc["@mozilla.org/widget/transferable;1"].createInstance(Ci.nsITransferable);
    t.init(null); t.addDataFlavor("text/plain");
    Services.clipboard.getData(t, Services.clipboard.kGlobalClipboard);
    const d = {}; t.getTransferData("text/plain", d);
    clip = d.value.QueryInterface(Ci.nsISupportsString).data;
  } catch (_) {}
  const wins = [...Services.wm.getEnumerator(null)];
  const b = gBrowser.selectedBrowser;
  let dialogs = 0;
  try { dialogs = gBrowser.getTabDialogBox(b).getTabDialogManager()._dialogs.length; } catch (_) {}
  const bar = gBrowser.getCachedFindBar();
  const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
  const db = await PlacesUtils.promiseDBConnection();
  const marks = (await db.execute("SELECT count(*) AS n FROM moz_bookmarks"))[0].getResultByName("n");
  return {
    bookmarks: marks,
    windows: wins.map((w) => w.document.documentElement.getAttribute("windowtype") || w.location.href).sort(),
    tabs: gBrowser.tabs.map((t) => [t.linkedBrowser.currentURI.spec, t.linkedBrowser.browsingContext?.currentWindowGlobal?.innerWindowId ?? 0,
      [...t.attributes].map((a) => a.name).filter((n) => n !== "style").sort().join(" "), t.group?.id ?? ""]),
    selected: gBrowser.tabs.indexOf(gBrowser.selectedTab),
    groups: gBrowser.getAllTabGroups().map((g) => [g.label, g.collapsed]),
    split: !!gBrowser.activeSplitView,
    popups: [...document.querySelectorAll("menupopup, panel")].filter((p) => p.state === "open").map((p) => p.id || p.localName),
    views: [...document.querySelectorAll("panelview[visible]")].map((v) => v.id),
    dialogs: [dialogs, !!window.gDialogBox?.isOpen],
    sidebar: [SidebarController.isOpen, SidebarController.currentID ?? "", document.getElementById("tabbrowser-tabs")?.hasAttribute("expanded")],
    find: !!bar && !bar.hidden,
    // "Find next" only moves the "2 of 9" of the bar.
    match: bar?.querySelector(".found-matches")?.getAttribute("data-l10n-args") ?? "",
    fullscreen: [window.fullScreen, !!document.fullscreenElement],
    zoom: ZoomManager.getZoomForBrowser(b),
    urlbar: [gURLBar.focused, gURLBar.value, gURLBar.view?.isOpen],
    focus: document.activeElement?.id || document.activeElement?.localName || "",
    root: [...document.documentElement.attributes].filter((a) => /^(hune|customizing|sizemode|inFullscreen)/i.test(a.name)).map((a) => a.name + "=" + a.value).sort(),
    hune: [...document.querySelectorAll("[id^=hune-]")].filter(visible).map((e) => e.id).sort(),
    space: (document.querySelector("#hune-spaces .hune-spaces-name")?.textContent ?? "").trim(),
    banners: document.querySelectorAll("notification-message").length,
    toolbar: document.getElementById("PersonalToolbar")?.collapsed,
    mode: window.windowState,
    prefs,
    clip,
  };
`;

const PAGE_STATE = `
  const a = document.activeElement;
  return [location.href, String(getSelection()), getSelection().anchorOffset, Math.round(scrollY),
    a?.value ?? "", a?.localName ?? "", !!document.fullscreenElement, window.visualViewport?.scale ?? 1,
    document.querySelector("video, audio")?.muted ?? ""];
`;

async function state(c: Ctx): Promise<Record<string, unknown>> {
  const win = await chrome<Record<string, unknown>>(c.m, STATE);
  let page: unknown = null;
  try {
    // In the chrome context the handle is the window's: switching to it
    // points the content context at the tab now selected.
    await c.m.setContext("chrome");
    const [window]: string[] = await c.m.send("WebDriver:GetWindowHandles");
    await c.m.send("WebDriver:SwitchToWindow", { handle: window });
    await c.m.setContext("content");
    page = await exec(c.m, PAGE_STATE);
  } catch { /* a page that takes no script: the window's state stands */ }
  await c.m.setContext("chrome");
  return { ...win, page };
}

const COPY = `
  Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString("sweep-sentinel");
  return true;
`;

interface Menu {
  name: string;
  /** The state the menu is used from. */
  prepare?: (c: Ctx) => Promise<unknown>;
  open: (c: Ctx) => Promise<string | null>;
}

function menus(): Menu[] {
  const byContext = (selector: string) => (c: Ctx) => context(c, selector);
  const inPage = (selector: string): Menu["open"] => async (c) => {
    if (selector === "#words") {
      await c.m.setContext("content");
      await exec(
        c.m,
        `getSelection().selectAllChildren(document.querySelector("#words")); return true;`,
      );
    }
    const [x, y] = await pagePoint(c, selector);
    await chrome(c.m, CLICK_AT, [x, y, 2, 0]);
    await sleep(800);
    const open: string[] = await chrome(c.m, POPUPS_OPEN);
    return open.includes("contentAreaContextMenu")
      ? "contentAreaContextMenu"
      : open[0] ?? null;
  };
  const text = async (c: Ctx) => await textPage(c);
  return [
    {
      name: "tab",
      prepare: text,
      open: byContext(".tabbrowser-tab[selected]"),
    },
    { name: "page", prepare: text, open: inPage("#plain") },
    { name: "link", prepare: text, open: inPage("#link") },
    { name: "image", prepare: text, open: inPage("#image") },
    { name: "selection", prepare: text, open: inPage("#words") },
    { name: "input", prepare: text, open: inPage("#field") },
    {
      name: "layout",
      prepare: text,
      open: byContext("#vertical-tabs-newtab-button"),
    },
    {
      name: "folder",
      prepare: async (c) => {
        await textPage(c);
        await chrome(
          c.m,
          `if (!gBrowser.getAllTabGroups().length) {
             const tabs = [1, 2].map((i) => gBrowser.addTrustedTab(arguments[0] + "/p/f" + i, { inBackground: true }));
             gBrowser.addTabGroup(tabs, { label: "${SEEDED}", insertBefore: tabs[0] });
             await new Promise((r) => setTimeout(r, 900));
           }
           return true;`,
          [c.base],
        );
      },
      open: byContext("tab-group .tab-group-label-container"),
    },
    {
      name: "space",
      prepare: text,
      open: async (c) => {
        await chrome(
          c.m,
          `document.querySelector("#hune-spaces .hune-spaces-name")?.click(); return true;`,
        );
        await sleep(600);
        const open: string[] = await chrome(c.m, POPUPS_OPEN);
        return open.find((p) => /space/i.test(p)) ?? null;
      },
    },
    {
      name: "bookmark",
      prepare: async (c) => {
        await textPage(c);
        await chrome(
          c.m,
          `const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
           if (!(await PlacesUtils.bookmarks.search({ title: "${SEEDED} mark" })).length) {
             await PlacesUtils.bookmarks.insert({ parentGuid: PlacesUtils.bookmarks.toolbarGuid, url: arguments[0], title: "${SEEDED} mark" });
           }
           setToolbarVisibility(document.getElementById("PersonalToolbar"), "always", false);
           await new Promise((r) => setTimeout(r, 1500));
           return true;`,
          [`${c.base}/p/bookmarked`],
        );
      },
      open: byContext("#PlacesToolbarItems toolbarbutton"),
    },
  ];
}

/** The app menu's buttons; those with no id are named by their class. */
const APP_BUTTONS = `[...PanelUI.mainView.querySelectorAll("toolbarbutton")]
  .filter((b) => b.getBoundingClientRect().width > 0)`;
const APP_KEY = `(b) => b.id || b.getAttribute("label") || b.className`;
const APP_ENTRIES = `
  return ${APP_BUTTONS}.map((b) => ({ path: [(${APP_KEY})(b)], id: b.id, label: b.getAttribute("label") || "",
    disabled: b.disabled === true || b.getAttribute("disabled") === "true", checked: false }));
`;

async function menuSweep(run: Run): Promise<void> {
  const { c, rec, step, wanted } = run;
  const skipped: string[] = [];
  const noEffect = async (
    name: string,
    before: Record<string, unknown>,
  ) => {
    await sleep(1200);
    const diff = changes(before, await state(c));
    if (!diff.length) {
      const file = path.join(c.o.out, "shots", `${fileName(name)}.png`);
      Deno.mkdirSync(path.dirname(file), { recursive: true });
      await c.m.setContext("chrome");
      Deno.writeFileSync(file, await c.m.takeScreenshot({ full: false }));
      rec.add("no-effect", `${name} has no visible effect`, "visible bug", {
        action: name,
        screenshot: file,
      });
    }
  };
  const fresh = async () => {
    await reset(c);
    await chrome(c.m, COPY);
  };
  const all: Menu[] = [
    {
      name: "app",
      open: async (x) => {
        await chrome(x.m, "PanelUI.show(); return true;");
        await sleep(800);
        return "appMenu-popup";
      },
    },
    ...menus(),
  ];
  for (const menu of all) {
    let entries: Entry[] = [];
    await step(`menu-${menu.name}`, async () => {
      await fresh();
      await menu.prepare?.(c);
      const popup = await menu.open(c);
      if (!popup) {
        rec.add("menus", `the ${menu.name} menu does not open`, "visible bug", {
          action: `menu-${menu.name}`,
        });
        return;
      }
      entries = menu.name === "app"
        ? await chrome(c.m, APP_ENTRIES)
        : await chrome(c.m, ENTRIES, [popup]);
    });
    for (const e of entries) {
      const name = `menu ${menu.name} > ${e.path.join(" > ")}`;
      if (!wanted(name)) continue;
      const why = e.disabled
        ? "disabled here"
        : e.checked
        ? "the choice already in effect"
        : skipReason(menu.name, e.path.join(" "), e.label);
      if (why) {
        skipped.push(`${name}: ${why}`);
        continue;
      }
      await step(name, async () => {
        await fresh();
        await menu.prepare?.(c);
        const before = await state(c);
        const popup = await menu.open(c);
        if (!popup) throw new Error("the menu does not open a second time");
        if (menu.name === "app") {
          await chrome(
            c.m,
            `${APP_BUTTONS}.find((b) => (${APP_KEY})(b) === arguments[0])?.click(); return true;`,
            [e.path[0]],
          );
        } else {
          try {
            await chrome(c.m, ACTIVATE, [popup, e.path]);
          } catch (err) {
            // Gone from the menu in this state, or a dialog came up.
            if (!/Menu item is hidden|unexpected alert/i.test(String(err))) {
              throw err;
            }
            rec.note(`${name}: ${String(err).split("\n")[0].slice(0, 160)}`);
            return;
          }
        }
        await noEffect(name, before);
      }, 60_000);
      // Spaces, folders and prefs an entry leaves behind: a clean session
      // once something was deleted or the layout changed for good.
      if (/delete|remove|close|unload|compact|sidebar|layout|bar/i.test(name)) {
        await run.restart();
      }
    }
  }
  for (const s of skipped) rec.note(`skipped ${s}`);
}

// ---------------------------------------------------------------------------
// Every shortcut, its effect checked

export interface Probe {
  /** The combo to press, when not the list's own wording. */
  press?: string;
  setup?: (c: Ctx) => Promise<unknown>;
  /** Why it is not pressed here. */
  skip?: string;
  /** Another way to send it (the wheel, a click). */
  send?: (c: Ctx) => Promise<unknown>;
}

const secondPage = async (c: Ctx) => {
  await openTab(c.m, `${c.base}/p/one`);
  await sleep(900);
  await chrome(
    c.m,
    `gBrowser.selectedBrowser.fixupAndLoadURIString(arguments[0], { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() }); return true;`,
    [`${c.base}/text`],
  );
  await sleep(1200);
};

const found = async (c: Ctx) => {
  await textPage(c);
  await press(c.m, "ctrl+f");
  await sleep(600);
  await chrome(
    c.m,
    `const f = gBrowser.getCachedFindBar(); f._findField.value = "dunes"; f._find(); return true;`,
  );
  await sleep(900);
};

const twoSpaces = async (c: Ctx) => {
  await chrome(c.m, NEW_SPACE, [`${SEEDED} other`]);
  await press(c.m, "ctrl+1");
  await sleep(900);
};

export const PROBES: Record<string, Probe> = {
  "Ctrl+T": {},
  "Ctrl+W": { setup: textPage },
  "Ctrl+Shift+T": {
    setup: async (c) => {
      await textPage(c);
      await chrome(
        c.m,
        "gBrowser.removeTab(gBrowser.selectedTab); return true;",
      );
    },
  },
  "Ctrl+Tab": { setup: textPage },
  "Ctrl+Shift+Tab": { setup: textPage },
  "Ctrl+M": { setup: textPage },
  "Ctrl+N": {},
  "Ctrl+Shift+N": {
    setup: (c) =>
      chrome(
        c.m,
        `const w = OpenBrowserWindow();
         await new Promise((r) => setTimeout(r, 2500));
         w.gBrowser.addTrustedTab("about:robots");
         await new Promise((r) => setTimeout(r, 1000));
         w.close();
         await new Promise((r) => setTimeout(r, 1000));
         return true;`,
      ),
  },
  "Ctrl+Shift+P": {},
  "Ctrl+Shift+W": {
    send: (c) =>
      chrome(
        c.m,
        `const w = OpenBrowserWindow();
         await new Promise((r) => w.addEventListener("load", r, { once: true }));
         await new Promise((r) => setTimeout(r, 2000));
         w.focus();
         const before = [...Services.wm.getEnumerator("navigator:browser")].length;
         const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
         if (!tip.beginInputTransactionForTests(w)) return false;
         const mk = (key, code, keyCode) => new w.KeyboardEvent("", { key, code, keyCode });
         const ctrl = mk("Control", "ControlLeft", 17), shift = mk("Shift", "ShiftLeft", 16), k = mk("W", "KeyW", 87);
         tip.keydown(ctrl); tip.keydown(shift); tip.keydown(k); tip.keyup(k); tip.keyup(shift); tip.keyup(ctrl);
         await new Promise((r) => setTimeout(r, 1500));
         document.documentElement.setAttribute("hune-sweep-closed", String(before - [...Services.wm.getEnumerator("navigator:browser")].length));
         return true;`,
      ),
  },
  "Ctrl+Shift+Q": { skip: "quits Hune (session smoke covers quitting)" },
  "F11": {},
  "Ctrl+L": {},
  "Alt+D": {},
  "Ctrl+K": {},
  "Ctrl+E": {},
  "F2": {},
  "Alt+Left": { setup: secondPage },
  "Alt+Right": {
    setup: async (c) => {
      await secondPage(c);
      await chrome(c.m, "gBrowser.goBack(); return true;");
      await sleep(900);
    },
  },
  "Alt+Home": { setup: textPage },
  "F5": { setup: textPage },
  "Ctrl+R": { setup: textPage },
  "Ctrl+F5": { setup: textPage },
  "Ctrl+Shift+R": { setup: textPage },
  "Esc": {
    press: "escape",
    setup: async (c) => {
      await textPage(c);
      await chrome(
        c.m,
        `gBrowser.selectedBrowser.fixupAndLoadURIString(arguments[0], { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() }); return true;`,
        [`${c.base}/slow`],
      );
    },
  },
  "Ctrl+F": { setup: textPage },
  "Ctrl+G": { setup: found },
  "F3": { setup: found },
  "Ctrl+Shift+G": { setup: found },
  "Shift+F3": { setup: found },
  "Ctrl++": { setup: textPage },
  "Ctrl+-": { setup: textPage },
  "Ctrl+0": {
    setup: async (c) => {
      await textPage(c);
      await chrome(c.m, "FullZoom.enlarge(); return 1;");
      await sleep(700);
    },
  },
  "Ctrl+Alt+wheel": {
    setup: textPage,
    send: (c) =>
      chrome(
        c.m,
        `const r = gBrowser.selectedBrowser.getBoundingClientRect();
         for (let i = 0; i < 4; i++) {
           window.windowUtils.sendWheelEvent(r.left + r.width / 2, r.top + r.height / 2, 0, -3, 0, WheelEvent.DOM_DELTA_LINE, 0x03, 0, -3, 0);
           await new Promise((r) => setTimeout(r, 150));
         }
         return true;`,
      ),
  },
  "Ctrl+P": { setup: textPage },
  "Ctrl+S": { skip: "opens a native file dialog" },
  "Ctrl+O": { skip: "opens a native file dialog" },
  "Ctrl+U": { setup: textPage },
  "Ctrl+I": { setup: textPage },
  "Ctrl+Shift+S": { setup: textPage },
  "Ctrl+Shift+]": { skip: "needs a playing video (QA video covers it)" },
  "F12": { setup: textPage },
  "Shift+Esc": { press: "shift+escape" },
  "Ctrl+D": { setup: textPage },
  "Ctrl+Shift+D": {},
  "Ctrl+Shift+B": {},
  "Ctrl+Shift+O": {},
  "Ctrl+H": {},
  "Ctrl+Shift+H": {},
  "Ctrl+J": {},
  "Ctrl+Shift+F": {},
  "Ctrl+Shift+Delete": {},
  "Ctrl+B": {},
  "Ctrl+1 to 9": { press: "ctrl+2", setup: twoSpaces },
  "Ctrl+Shift+Space": {},
  "Ctrl+Alt+Right": { setup: twoSpaces },
  "Ctrl+Alt+Left": { setup: twoSpaces },
  "Alt+click": {
    setup: textPage,
    send: async (c) => {
      const [x, y] = await pagePoint(c, "#link");
      await chrome(c.m, CLICK_AT, [x, y, 0, 1]);
    },
  },
};

async function shortcutSweep(run: Run): Promise<void> {
  const { c, rec, step, wanted } = run;
  for (const entry of SHORTCUT_LIST) {
    const name = `shortcut ${entry.keys}`;
    const probe = PROBES[entry.keys];
    if (!wanted(name)) continue;
    if (!probe) {
      rec.add("shortcuts", `no probe for ${entry.keys}`, "cosmetic", {
        category: "harness",
      });
      continue;
    }
    if (probe.skip) {
      rec.note(`skipped ${name}: ${probe.skip}`);
      continue;
    }
    await step(name, async () => {
      await reset(c);
      await probe.setup?.(c);
      await chrome(
        c.m,
        `gBrowser.selectedBrowser.focus(); document.documentElement.removeAttribute("hune-sweep-closed"); return true;`,
      );
      await sleep(500);
      const before = await state(c);
      if (probe.send) await probe.send(c);
      else {
        await chrome(
          c.m,
          KEY,
          keyArgs(probe.press ?? entry.keys.toLowerCase()),
        );
      }
      await sleep(1500);
      const diff = changes(before, await state(c));
      if (!diff.length) {
        const file = path.join(c.o.out, "shots", `${fileName(name)}.png`);
        Deno.mkdirSync(path.dirname(file), { recursive: true });
        await c.m.setContext("chrome");
        Deno.writeFileSync(file, await c.m.takeScreenshot({ full: false }));
        rec.add(
          "no-effect",
          `${entry.keys} (${entry.action}) has no visible effect`,
          "visible bug",
          { action: name, screenshot: file },
        );
      }
    }, 60_000);
    // A shortcut may leave a dialog, a window or DevTools behind.
    if (/Ctrl\+(Shift\+)?[DINPSU]$|F12|Delete|Shift\+Esc/.test(entry.keys)) {
      await run.restart();
    }
  }
}

// ---------------------------------------------------------------------------
// The autotest's phases, under the shard's configuration

async function phase(sh: Shard, o: Ctx["o"]): Promise<void> {
  const script = sh.kind === "explore" ? "qa-explore.ts" : "qa-monkey.ts";
  const prefs = configPrefs(sh.config);
  const minutes = Number(arg("--minutes", "10"));
  const extra = sh.kind === "monkey"
    ? [
      "--minutes",
      String(minutes),
      "--seed",
      arg("--seed", String(monkeySeed(Math.floor(Date.now() / 1000), sh.name))),
    ]
    : [];
  const child = new Deno.Command(Deno.execPath(), {
    args: [
      "run",
      "-A",
      path.join(ROOT, "hune", script),
      "--bin",
      o.bin,
      "--out",
      o.out,
      "--step",
      sh.name,
      "--prefs",
      JSON.stringify(prefs),
      ...(o.quiet ? ["--quiet"] : []),
      ...extra,
    ],
    cwd: ROOT,
  }).spawn();
  const limit = sh.kind === "monkey" ? minutes * 60 + 600 : 3600;
  const timer = setTimeout(() => {
    try {
      child.kill();
    } catch { /* gone */ }
  }, limit * 1000);
  await child.status;
  clearTimeout(timer);
  // Its own result file: the shard's configuration goes on each finding.
  const file = path.join(o.out, `phase-${sh.name}.json`);
  let result: PhaseResult;
  try {
    result = JSON.parse(Deno.readTextFileSync(file));
  } catch {
    result = {
      phase: sh.kind,
      ok: false,
      seconds: limit,
      findings: [
        makeFinding(
          sh.kind,
          "phase",
          `${sh.name} wrote no result`,
          "visible bug",
          {
            category: "harness",
          },
        ),
      ],
      metrics: {},
    };
  }
  for (const f of result.findings) f.where = configLabel(sh.config);
  Deno.mkdirSync(o.out, { recursive: true });
  Deno.writeTextFileSync(file, JSON.stringify(result, null, 2));
}

// ---------------------------------------------------------------------------
// Report

/**
 * Every shard's result in `dir`: a folder per shard, or, when only one
 * artifact was downloaded, its files in `dir` itself.
 */
export function readShards(dir: string): (ShardResult & { folder: string })[] {
  const out: (ShardResult & { folder: string })[] = [];
  const read = (folder: string, name: string) => {
    const results: PhaseResult[] = [];
    let shardName = name.replace(/^sweep-/, "");
    for (const f of Deno.readDirSync(folder)) {
      const m = /^phase-(.+)\.json$/.exec(f.name);
      if (!m) continue;
      if (!name) shardName = m[1];
      try {
        results.push(
          JSON.parse(Deno.readTextFileSync(path.join(folder, f.name))),
        );
      } catch { /* cut short */ }
    }
    if (shardName) out.push({ shard: shardName, folder, results });
  };
  read(dir, "");
  for (const e of Deno.readDirSync(dir)) {
    if (e.isDirectory && e.name !== "shots") {
      read(path.join(dir, e.name), e.name);
    }
  }
  return out;
}

export function exceptions(): Exception[] {
  return JSON.parse(
    Deno.readTextFileSync(path.join(ROOT, "hune", "sweep-exceptions.json")),
  ).exceptions;
}

export function writeReport(
  shardsDir: string,
  out: string,
  planned: string[],
  head: Record<string, string>,
): string {
  const got = readShards(shardsDir);
  const merged = merge(got, exceptions());
  Deno.mkdirSync(path.join(out, "shots"), { recursive: true });
  for (const f of merged.findings) {
    if (!f.source) continue;
    const base = f.source.file.split(/[\\/]/).pop()!;
    const name = `${f.source.shard}-${base}`;
    const from = got.find((g) => g.shard === f.source!.shard)!.folder;
    try {
      Deno.copyFileSync(
        path.join(from, "shots", base),
        path.join(out, "shots", name),
      );
      f.screenshot = `shots/${name}`;
    } catch { /* no screenshot was taken */ }
  }
  const summaries = summarize(
    planned.length ? planned : got.map((g) => g.shard),
    got,
  );
  const text = renderSweep(merged, summaries, head);
  Deno.writeTextFileSync(path.join(out, "deep-sweep-report.md"), text);
  Deno.writeTextFileSync(
    path.join(out, "deep-sweep-report.json"),
    JSON.stringify({ head, shards: summaries, ...merged }, null, 2),
  );
  return text;
}

// ---------------------------------------------------------------------------

async function main(): Promise<number> {
  const cmd = Deno.args[0];
  if (cmd === "plan") {
    console.log(
      JSON.stringify({
        include: planShards(arg("--only", "")).map((s) => ({ shard: s.name })),
      }),
    );
    return 0;
  }
  if (cmd === "report") {
    const out = path.resolve(arg("--out", "_dist/hune-sweep/report"));
    const head = JSON.parse(arg("--head", "{}"));
    const text = writeReport(
      path.resolve(arg("--shards", "_dist/hune-sweep")),
      out,
      arg("--planned", "").split(",").filter(Boolean),
      head,
    );
    console.log(text.slice(0, 3000));
    return 0;
  }
  if (cmd === "run") {
    const sh = shard(arg("--shard", ""));
    const o = {
      bin: path.resolve(arg("--bin", "")),
      out: path.resolve(arg("--out", `_dist/hune-sweep/${sh.name}`)),
      quiet: flag("--quiet"),
    };
    // writePhase names the file after the step.
    if (!flag("--step")) Deno.args.push("--step", sh.name);
    Deno.mkdirSync(o.out, { recursive: true });
    if (sh.kind === "explore" || sh.kind === "monkey") await phase(sh, o);
    else {
      await framed(sh, o, async (run, pdf) => {
        if (sh.kind === "tour") await tour(run, pdf);
        else if (sh.kind === "menus") await menuSweep(run);
        else await shortcutSweep(run);
      });
    }
    return 0;
  }
  console.log("usage: sweep.ts plan | run | report (docs/autotest.md)");
  return 2;
}

if (import.meta.main) Deno.exit(await main());
