// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: check `closed-windows` (#425). A closed window
// must give all its memory back: windows are opened, used and closed, then
// the first window is closed with another left, and about:memory's
// window-objects may hold no detached document. Nor may a window leave a
// listener on the list of data breaches, with its copy of it (#426).
//
// Marionette keeps every closed window itself while its session is open
// (its WindowManager maps each tab's context to its window): measured
// through it, Hune seems to hold 8 MB per window it does not hold. So the
// connection ends first, and the script below runs inside the browser on its
// own, writes its report to a file and quits.

import * as path from "@std/path";
import { type Finding, finding, sleep, start } from "./qa-core.ts";

const PAGES = [
  "about:hune-downloads",
  "about:settings",
  "about:history",
  "about:bookmarks",
  "about:addons",
];
const ROUNDS = 3;

/** One line of the report. */
interface Report {
  label: string;
  /** Windows closed so far, and how many of them still exist. */
  closed: number;
  alive: number;
  /** MB of the detached documents, by address. */
  detached: Record<string, number>;
  /** Listeners on the list of data breaches the site panel reads. */
  breachListeners: number;
}

/** Runs in a sandbox of its own in the browser: `OUT`, `PAGES`, `ROUNDS` are its globals. */
const SCRIPT = `
const timers = new Set();
const wait = (ms) => new Promise((done) => {
  const t = Cc["@mozilla.org/timer;1"].createInstance(Ci.nsITimer);
  timers.add(t);
  t.initWithCallback(() => { timers.delete(t); done(); }, ms, Ci.nsITimer.TYPE_ONE_SHOT);
});
const closed = [];
const open = async (options) => {
  const w = Services.wm.getMostRecentWindow("navigator:browser").OpenBrowserWindow(options);
  await new Promise((r) => w.addEventListener("load", r, { once: true }));
  while (!w.gBrowserInit?.delayedStartupFinished) await wait(100);
  await wait(1500);
  return w;
};
const close = (w) => {
  closed.push(w.docShell.outerWindowID);
  w.close();
};
const used = async (options, pages) => {
  const w = await open(options);
  for (const url of pages) {
    w.gBrowser.selectedTab = w.gBrowser.addTrustedTab(url);
    await wait(1200);
  }
  close(w);
  await wait(500);
};
const report = async (label) => {
  const mgr = Cc["@mozilla.org/memory-reporter-manager;1"].getService(Ci.nsIMemoryReporterManager);
  for (let i = 0; i < 3; i++) {
    await new Promise((r) => mgr.minimizeMemoryUsage(r));
    await wait(1000);
  }
  const detached = {};
  await new Promise((r) => mgr.getReports((process, path, _kind, _units, amount) => {
    if (process && !process.startsWith("Main")) return;
    const url = path.match(/^explicit\\/window-objects\\/top\\(none\\).*?\\/window\\(([^)]*)\\)/)?.[1];
    if (url) detached[url.replaceAll("\\\\", "/")] = (detached[url.replaceAll("\\\\", "/")] ?? 0) + amount / 1048576;
  }, null, r, null, false));
  const { RemoteSettings } = ChromeUtils.importESModule("resource://services-settings/remote-settings.sys.mjs");
  const breachListeners = RemoteSettings("fxmonitor-breaches")._listeners.get("sync").length;
  return { label, breachListeners, closed: closed.length, alive: closed.filter((i) => Services.wm.getOuterWindowWithId(i)).length, detached };
};
(async () => {
  const out = [];
  try {
    // The connection ends meanwhile.
    await wait(4000);
    for (const [label, options] of [["normal windows", {}], ["private windows", { private: true }]]) {
      for (let i = 0; i < ROUNDS; i++) await used(options, i ? [] : PAGES);
      out.push(await report(label));
    }
    const first = Cu.getWeakReference(Services.wm.getMostRecentWindow("navigator:browser"));
    await open({});
    close(first.get());
    await wait(5000);
    out.push(await report("the first window, another left"));
  } catch (e) {
    out.push({ error: String(e) + " " + e?.stack });
  }
  await IOUtils.writeJSON(OUT, out, { tmpPath: OUT + ".tmp" });
  Services.startup.quit(Ci.nsIAppStartup.eForceQuit);
})();
`;

export async function checkClosedWindows(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, {
    prefs: {
      "hune.onboarding.done": true,
      "browser.shell.checkDefaultBrowser": false,
    },
  });
  const dir = Deno.makeTempDirSync({ prefix: "hune-qa-closed-" });
  const file = path.join(dir, "report.json");
  const exited = s.child.status;
  let reports: (Report & { error?: string })[] | null = null;
  try {
    await s.m.setContext("chrome");
    await sleep(3000);
    await s.m.executeScript(
      `const [code, out, pages, rounds] = arguments;
       // Nothing of this script's own scope: Marionette destroys it with the session.
       const G = Cu.getGlobalForObject(Services);
       const box = new G.Cu.Sandbox(G.Services.scriptSecurityManager.getSystemPrincipal());
       for (const n of ["Services", "Cc", "Ci", "Cu", "ChromeUtils", "IOUtils"]) box[n] = G[n];
       Object.assign(box, { OUT: out, PAGES: Cu.cloneInto(pages, box), ROUNDS: rounds });
       // Gecko refuses a system script whose file is not one of its own.
       Cu.evalInSandbox(code, box, null, "chrome://hune/content/qa-closed-windows.js", 1);
       return true;`,
      [SCRIPT, file, PAGES, ROUNDS],
    );
    // The connection too: its driver holds the window it was in.
    await s.m.close();
    const quit = await Promise.race([
      exited.then(() => true),
      sleep(180_000).then(() => false),
    ]);
    if (quit) reports = JSON.parse(Deno.readTextFileSync(file));
  } finally {
    try {
      s.child.kill();
    } catch { /* it quit by itself */ }
    await exited;
  }
  d.reports = reports;
  const bad = (what: string, evidence: unknown) =>
    f.push(
      finding(
        "closed-windows",
        what,
        JSON.stringify(evidence),
        "visible bug",
        "browser-features/chrome/common",
      ),
    );
  if (reports?.length !== 3 || reports.some((r) => r.error)) {
    bad("the windows could not be measured", reports);
    return;
  }
  for (const r of reports) {
    if (r.alive || Object.keys(r.detached).length) {
      bad(`closed windows stay in memory: ${r.label}`, r);
    }
  }
  if (reports[1].breachListeners > reports[0].breachListeners) {
    bad("closed windows leave their copy of the list of breaches", reports);
  }
}
