// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: check `tab-trim` (#374). A tab left for a while
// gives memory back, once, and stays loaded (hune-modules/HuneTabTrim.sys.mjs,
// docs/light.md "Tabs left awake"). Every tab is a site of its own, so a
// process of its own; the delay is 3 s instead of 5 minutes. What is read is
// the notice sent after each process, against the processes of the tabs.

import * as path from "@std/path";
import {
  type Finding,
  finding,
  poll,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";

const AFTER_PREF = "hune.memory.tabTrimAfterSec";
/** Tabs that must give memory back. */
export const TRIMMED = ["plain", "frame", "worker"];
/** Tabs that must be left alone, by the name of their case. */
export const KEPT: Record<string, string> = {
  typed: "text typed in a field",
  editor: "text typed in an editor (contenteditable)",
  upload: "an upload in progress",
  sound: "a tab with sound",
  camera: "a tab using the camera",
  call: "a tab in a call",
  awake: 'a tab marked "Never sleep"',
  pinned: "a pinned tab",
  split: "the other pane of the split view on screen",
  front: "the tab on screen",
};
const UPLOAD_BYTES = 3_000_000;

const page = (name: string, port: number) =>
  `<!doctype html><title>${name}</title><input id="field">
<div id="editor" contenteditable style="height:40px"></div>
${
    ["frame", "front"].includes(name)
      ? `<iframe src="http://shared.localhost:${port}/inner"></iframe>`
      : ""
  }
<script>
window.kept = "still here";
window.garbage = new WeakRef({ big: new Array(1e6).fill(1) });
const file = () => new Blob([new Uint8Array(${UPLOAD_BYTES})]);
const send = (to) => fetch(to, { method: "POST", body: file() });
if (document.title === "upload") send("/send");
if (document.title === "worker") {
  const run = (bytes) => fetch(origin + "/send-worker",
    { method: "POST", body: new Uint8Array(bytes) });
  const src = "const origin = " + JSON.stringify(location.origin) +
    ";(" + run + ")(${UPLOAD_BYTES})";
  window.w = new Worker(URL.createObjectURL(new Blob([src])));
}
if (document.title === "camera") {
  navigator.mediaDevices.getUserMedia({ video: true }).then((s) => window.s = s);
}
if (document.title === "call") {
  window.pc = new RTCPeerConnection();
  pc.createDataChannel("x");
  pc.setLocalDescription();
}
</script>`;

/** Chrome script: a letter typed in the page with real key events. */
const TYPE = `return (async () => {
  const [name, id] = arguments;
  const wait = (t) => new Promise((r) => setTimeout(r, t));
  const tab = window.__trim.tabs[name];
  gBrowser.selectedTab = tab;
  await wait(800);
  tab.linkedBrowser.focus();
  const type = (id) => {
    content.document.getElementById(id).focus();
    const tip = Cc["@mozilla.org/text-input-processor;1"]
      .createInstance(Ci.nsITextInputProcessor);
    tip.beginInputTransactionForTests(content);
    const key = new content.KeyboardEvent("", { key: "h", code: "KeyH" });
    tip.keydown(key);
    tip.keyup(key);
  };
  tab.linkedBrowser.messageManager.loadFrameScript(
    "data:,(" + encodeURIComponent(type) + ")('" + id + "')", false);
  await wait(800);
})();`;

export async function checkTabTrim(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(finding("tab-trim", what, JSON.stringify(got), "visible bug"));
  let release = () => {};
  const held = new Promise<void>((r) => release = r);
  let workerBytes = -1;
  const server: Deno.HttpServer<Deno.NetAddr> = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    async (req): Promise<Response> => {
      const url = new URL(req.url);
      if (url.pathname.startsWith("/send")) {
        // Read slowly to the end of the check: the body stays on its way.
        let bytes = 0;
        for await (const chunk of req.body!) {
          bytes += chunk.length;
          if (bytes > 200_000) await held;
        }
        if (url.pathname === "/send-worker") workerBytes = bytes;
        return new Response("ok");
      }
      if (url.pathname === "/download") {
        return new Response(
          new ReadableStream({
            async start(c) {
              c.enqueue(new Uint8Array(1000));
              await held;
              c.close();
            },
          }),
          { headers: { "content-type": "application/octet-stream" } },
        );
      }
      return new Response(page(url.pathname.slice(1), server.addr.port), {
        headers: { "content-type": "text/html" },
      });
    },
  );
  const port = server.addr.port;
  const dir = Deno.makeTempDirSync({ prefix: "hune-qa-trim-" });
  const s: Session = await start(bin, {
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "hune.onboarding.done": true,
      "hune.onboarding.shown": true,
      "hune.memory.idleReclaim": '{"enabled":false}',
      "media.navigator.streams.fake": true,
      "media.navigator.permission.fake": true,
      "permissions.default.camera": 1,
      [AFTER_PREF]: 0,
    },
  });
  const { m } = s;
  const run = async <T>(script: string, args: unknown[] = []) => {
    await m.setContext("chrome");
    return await m.executeScript(script, args) as T;
  };
  /** The names of the tabs whose process gave memory back, in order. */
  const log = () => run<string[]>("return window.__trim.log;");
  /** One pass now; true when it waits for the user's hands to stop. */
  const pass = () =>
    run<boolean | null>(
      `return window.__trim.module?.check() ?? null;`,
    );
  try {
    await sleep(6000);
    await run(
      `const tabs = {}, log = [];
       let module = null;
       try {
         module = ChromeUtils.importESModule(
           "resource://hune-modules/HuneTabTrim.sys.mjs").HuneTabTrim;
       } catch {}
       window.__trim = { tabs, log, module };
       Services.obs.addObserver((_s, _t, data) => {
         const { pid } = JSON.parse(data);
         const name = Object.keys(tabs).find((n) =>
           tabs[n].linkedBrowser.browsingContext.currentWindowGlobal?.osPid === pid);
         log.push(name ?? "a frame");
       }, "hune-tab-trim");`,
    );
    for (const name of [...TRIMMED, ...Object.keys(KEPT)]) {
      await run(
        `return (async () => {
           const [name, port] = arguments;
           const url = "http://" + name + ".localhost:" + port + "/" + name;
           const t = gBrowser.addTrustedTab(url);
           gBrowser.selectedTab = window.__trim.tabs[name] = t;
           for (let i = 0; i < 80; i++) {
             await new Promise((r) => setTimeout(r, 250));
             if (t.linkedBrowser.currentURI.spec === url && !t.hasAttribute("busy")) break;
           }
         })();`,
        [name, port],
      );
    }
    await run(TYPE, ["typed", "field"]);
    await run(TYPE, ["editor", "editor"]);
    await run(
      `return (async () => {
         const { tabs } = window.__trim;
         tabs.sound.setAttribute("soundplaying", "true");
         tabs.awake.setAttribute("hune-never-sleep", "true");
         window.dispatchEvent(new CustomEvent("HuneNeverSleepChanged"));
         gBrowser.pinTab(tabs.pinned);
         gBrowser.selectedTab = tabs.split;
         gBrowser.addTabSplitView([tabs.split, tabs.front]);
         await new Promise((r) => setTimeout(r, 500));
         gBrowser.selectedTab = tabs.front;
         const { Downloads } = ChromeUtils.importESModule(
           "resource://gre/modules/Downloads.sys.mjs");
         const download = await Downloads.createDownload({
           source: arguments[0], target: arguments[1] });
         await (await Downloads.getList(Downloads.ALL)).add(download);
         download.start().catch(() => {});
         window.__trim.download = download;
       })();`,
      [`http://127.0.0.1:${port}/download`, path.join(dir, "file.bin")],
    );
    await sleep(4000);

    // A download runs: nothing.
    await run(`Services.prefs.setIntPref(arguments[0], 3);`, [AFTER_PREF]);
    await pass();
    const downloading = await log();
    // The user types: nothing, and the pass says it is waiting.
    const waiting = await run<boolean | null>(
      `return (async () => {
         await window.__trim.download.cancel();
         const idle = Cc["@mozilla.org/widget/useridleservice;1"]
           .getService(Ci.nsIUserIdleServiceInternal);
         idle.resetIdleTimeOut(0);
         window.__trim.typing = setInterval(() => idle.resetIdleTimeOut(0), 300);
         return window.__trim.module?.check() ?? null;
       })();`,
    );
    const typing = await log();
    d.quiet = { downloading, waiting, typing };
    if (downloading.length) {
      fail("a tab gave memory back during a download", downloading);
    }
    if (typing.length || waiting === false) {
      fail("a tab gave memory back while the user typed", { typing, waiting });
    }

    // Hands off: the browser's own timer does it, within 30 s and the pauses.
    await run(`clearInterval(window.__trim.typing);`);
    const done = await poll(
      log,
      (names) => TRIMMED.every((n) => names.includes(n)),
      75,
    );
    // The rest of that pass, then another one: nothing more.
    await sleep(6000);
    await pass();
    const all = await log();
    d.trimmed = all;
    for (const name of TRIMMED) {
      const n = all.filter((x) => x === name).length;
      if (n !== 1) {
        fail(
          `the tab "${name}", left for a while, gave memory back ${n} times instead of once`,
          {
            done,
            all,
          },
        );
      }
    }
    for (const [name, what] of Object.entries(KEPT)) {
      if (all.includes(name)) fail(`${what} was not left alone`, all);
    }
    // The frame's process also draws a frame of the tab on screen.
    if (all.includes("a frame")) {
      fail("a process used by the tab on screen gave memory back", all);
    }

    // The page is still there, only its rubbish is gone.
    const state = await run<Record<string, unknown>>(
      `return (async () => {
         const { tabs } = window.__trim;
         const read = await new Promise((done) => {
           const mm = tabs.plain.linkedBrowser.messageManager;
           mm.addMessageListener("hune-qa-trim", (msg) => done(msg.data));
           mm.loadFrameScript("data:,(" + encodeURIComponent(() => {
             const w = content.wrappedJSObject;
             sendAsyncMessage("hune-qa-trim",
               { kept: w.kept, garbage: w.garbage.deref() !== undefined });
           }) + ")()", false);
         });
         return { ...read, asleep: tabs.plain.hasAttribute("pending") };
       })();`,
    );
    d.page = state;
    if (state.kept !== "still here" || state.asleep) {
      fail("the page did not stay loaded", state);
    }
    if (state.garbage) fail("the page's memory was not collected", state);

    // Used and left again: once more. The field emptied: nothing to keep.
    const again = await run<string[]>(
      `return (async () => {
         const { tabs, log, module } = window.__trim;
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const from = log.length;
         gBrowser.selectedTab = tabs.plain;
         await wait(1000);
         gBrowser.selectedTab = tabs.typed;
         tabs.typed.linkedBrowser.messageManager.loadFrameScript(
           "data:,content.document.getElementById('field').value = ''", false);
         await wait(1000);
         gBrowser.selectedTab = tabs.front;
         await wait(4000);
         module?.askAgain.clear();
         for (let i = 0; i < 8 && log.length < from + 2; i++) {
           await module?.check();
           await wait(500);
         }
         return log.slice(from).sort();
       })();`,
    );
    d.again = again;
    if (JSON.stringify(again) !== '["plain","typed"]') {
      fail(
        "a tab used and left again, and a tab whose field was emptied, did not each give memory back once",
        again,
      );
    }

    release();
    await poll(() => Promise.resolve(workerBytes), (n) => n >= 0, 20);
    d.workerBytes = workerBytes;
    if (workerBytes !== UPLOAD_BYTES) {
      fail("an upload sent by a worker did not arrive whole", workerBytes);
    }
  } finally {
    release();
    await quit(s);
    await server.shutdown();
    Deno.removeSync(dir, { recursive: true });
  }
}
