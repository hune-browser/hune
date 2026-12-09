// SPDX-License-Identifier: MPL-2.0
//
// Cost of compact mode's peek on the page: Hune in compact mode ("left") on a
// heavy local page; the peek attribute is set and removed 10 times through
// Marionette, as peek.ts does. The page counts its own resize events and its
// frame gaps (rAF) and reports them; the chrome counts its frame gaps too.
// --baseline: the same toggles outside compact mode (nothing moves).
//
//   deno run -A hune/peek-probe.ts --exe <hune.exe> [--baseline] [--prefs <json>]

import { start } from "./qa-core.ts";
import { BASE_PREFS, chrome, close, sleep } from "./autotest-browser.ts";
import { NEUTRAL_PREFS } from "./bench-browsers-core.ts";
import { cleanupSandboxes, endGuard, startGuard } from "./qa-sandbox.ts";

const arg = (n: string) => {
  const i = Deno.args.indexOf(n);
  return i < 0 ? undefined : Deno.args[i + 1];
};
const exe = arg("--exe")!;
let stats: unknown = {};
const rows = Array.from(
  { length: 3000 },
  (_, i) =>
    `<div class=r><b>${i}</b><span>${
      "lorem ipsum dolor sit amet ".repeat(4)
    }</span><i></i></div>`,
).join("");
const page = `<!doctype html><meta charset=utf-8><title>peek</title>
<style>body{margin:0;font:14px system-ui}.r{display:flex;gap:8px;padding:6px;border-bottom:1px solid #ddd}.r span{flex:1}.r i{width:20%;height:12px;background:linear-gradient(90deg,#e9d8c0,#c9a27e);border-radius:6px}</style>
${rows}
<script>
let resizes = 0, gaps = [], last = 0, run = false;
addEventListener("resize", () => resizes++);
const loop = (t) => { if (last) gaps.push(t - last); last = t; if (run) requestAnimationFrame(loop); };
addEventListener("message", (e) => {
  if (e.data === "start") { resizes = 0; gaps = []; last = 0; run = true; requestAnimationFrame(loop); }
  if (e.data === "stop") { run = false; const s = [...gaps].sort((a,b)=>a-b);
    fetch("/stats", { method: "POST", body: JSON.stringify({ resizes, frames: gaps.length, long: gaps.filter(g => g > 25).length, p95: s[Math.floor(s.length*0.95)] ?? 0, max: s[s.length-1] ?? 0 }) }); }
});
</script>`;
const server = Deno.serve(
  { hostname: "127.0.0.1", port: 0, onListen() {} },
  async (req) => {
    const u = new URL(req.url);
    if (u.pathname === "/stats") {
      stats = await req.json();
      return new Response(null, { status: 204 });
    }
    return new Response(page, { headers: { "content-type": "text/html" } });
  },
);
const base = `http://127.0.0.1:${server.addr.port}`;
const guard = await startGuard();
const profile = Deno.makeTempDirSync({ prefix: "hune-peek-profile-" });
try {
  const s = await start("", {
    profile,
    prefs: {
      ...BASE_PREFS,
      ...NEUTRAL_PREFS,
      "hune.compact.enabled": !Deno.args.includes("--baseline"),
      "hune.compact.mode": "left",
      ...JSON.parse(arg("--prefs") ?? "{}"),
    },
    headed: true,
    args: [base + "/"],
    exe,
  });
  await sleep(8000);
  const r = await chrome<unknown>(
    s.m,
    `const root = document.documentElement;
     return { compact: root.getAttribute("hune-compact"), anim: getComputedStyle(root).getPropertyValue("--hune-anim") };`,
  ).catch((e) => ({ error: String(e) }));
  console.log(JSON.stringify(r));
  // The page is told to start and stop through its own window (a content script).
  await s.m.setContext("content");
  await s.m.executeScript(`window.postMessage("start", "*"); return true;`);
  await s.m.setContext("chrome");
  const chromeGaps = await chrome<unknown>(
    s.m,
    `const root = document.documentElement;
     const gaps = []; let last = 0, run = true;
     const loop = (t) => { if (last) gaps.push(t - last); last = t; if (run) requestAnimationFrame(loop); };
     requestAnimationFrame(loop);
     const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
     const w0 = gBrowser.selectedBrowser.getBoundingClientRect().width;
     let widths = new Set();
     const obs = () => widths.add(Math.round(gBrowser.selectedBrowser.getBoundingClientRect().width));
     for (let i = 0; i < 10; i++) {
       root.setAttribute("hune-sidebar-peek", "");
       for (let k = 0; k < 20; k++) { await wait(16); obs(); }
       await wait(300);
       root.removeAttribute("hune-sidebar-peek");
       for (let k = 0; k < 20; k++) { await wait(16); obs(); }
       await wait(300);
     }
     run = false;
     const s = [...gaps].sort((a,b)=>a-b);
     return { frames: gaps.length, long: gaps.filter(g => g > 25).length, p95: s[Math.floor(s.length*0.95)], max: s[s.length-1], distinctWidths: widths.size, w0 };`,
  );
  await s.m.setContext("content");
  await s.m.executeScript(`window.postMessage("stop", "*"); return true;`);
  await s.m.setContext("chrome");
  await sleep(1500);
  console.log(
    JSON.stringify({
      variant: Deno.args.slice(2).join(" "),
      chrome: chromeGaps,
      page: stats,
    }),
  );
  await close(s);
} finally {
  await server.shutdown();
  cleanupSandboxes();
  try {
    Deno.removeSync(profile, { recursive: true });
  } catch { /* busy */ }
  await endGuard(guard);
}
