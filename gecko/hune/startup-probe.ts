// SPDX-License-Identifier: MPL-2.0
//
// What a warm start loads, and what the idle parent holds: one browser (Hune
// or the bare runtime), a throwaway profile started once for --warm seconds,
// then started again on a blank page; 15 s later, through Marionette: the
// startup timestamps, the ES modules loaded in the parent, the parent's
// memory reporters, the processes and their memory, the chrome DOM size.
//
//   deno run -A hune/startup-probe.ts --exe <browser.exe> [--hune] [--warm 60]
//       [--prefs <json>] [--out <file.json>]

import { start } from "./qa-core.ts";
import { BASE_PREFS, chrome, close, sleep } from "./autotest-browser.ts";
import { NEUTRAL_PREFS } from "./bench-browsers-core.ts";
import { cleanupSandboxes, endGuard, startGuard } from "./qa-sandbox.ts";

const arg = (n: string) => {
  const i = Deno.args.indexOf(n);
  return i < 0 ? undefined : Deno.args[i + 1];
};
const exe = arg("--exe")!;
const warm = Number(arg("--warm") ?? 60);
const prefs = {
  ...(Deno.args.includes("--hune") ? BASE_PREFS : {}),
  ...NEUTRAL_PREFS,
  ...JSON.parse(arg("--prefs") ?? "{}"),
};
const env: Record<string, string> = {};
const gp = arg("--gecko-profile");
if (gp) {
  env.MOZ_PROFILER_STARTUP = "1";
  env.MOZ_PROFILER_STARTUP_FEATURES = "js,stackwalk,cpu";
  env.MOZ_PROFILER_STARTUP_INTERVAL = "1";
  env.MOZ_PROFILER_SHUTDOWN = gp;
}

const guard = await startGuard();
const profile = Deno.makeTempDirSync({ prefix: "hune-probe-profile-" });
try {
  if (warm > 0) {
    const w = await start("", {
      profile,
      prefs,
      headed: true,
      args: ["about:blank"],
      exe,
    });
    await sleep(warm * 1000);
    await close(w);
    await sleep(3000);
  }
  const s = await start("", {
    profile,
    prefs,
    headed: true,
    args: ["about:blank"],
    exe,
    env,
  });
  await sleep(15_000);
  const r = await chrome<unknown>(
    s.m,
    `const si = Services.startup.getStartupInfo();
     const t0 = si.process.getTime();
     const st = {};
     for (const [k, v] of Object.entries(si)) if (v && v.getTime) st[k] = v.getTime() - t0;
     const mods = Cu.loadedESModules;
     const mm = Cc["@mozilla.org/memory-reporter-manager;1"].getService(Ci.nsIMemoryReporterManager);
     const mem = {};
     for (const k of ["explicit", "resident", "residentUnique", "heapAllocated", "JSMainRuntimeGCHeap", "JSMainRuntimeRealmsSystem", "JSMainRuntimeRealmsUser", "imagesContentUsedUncompressed", "storageSQLite", "lowMemoryEventsPhysical", "ghostWindows"]) {
       try { const v = mm[k]; mem[k] = k.startsWith("JSMainRuntimeRealms") || k === "ghostWindows" ? v : Math.round(v / 1048576 * 10) / 10; } catch (e) { mem[k] = null; }
     }
     const info = await ChromeUtils.requestProcInfo();
     const procs = [{ type: "parent", mb: Math.round(info.memory / 1048576) }];
     for (const c of info.children) procs.push({ type: c.type + (c.origin ? ":" + c.origin.slice(0, 40) : ""), mb: Math.round(c.memory / 1048576) });
     const doc = Services.wm.getMostRecentWindow("navigator:browser").document;
     return { startup: st, modules: mods.length, moduleList: mods, mem, procs,
       chromeNodes: doc.getElementsByTagName("*").length,
       sheets: doc.styleSheets.length,
       windows: [...Services.wm.getEnumerator(null)].length };`,
  );
  await close(s);
  const out = arg("--out");
  if (out) Deno.writeTextFileSync(out, JSON.stringify(r, null, 2));
  // deno-lint-ignore no-explicit-any
  const x = r as any;
  console.log(
    JSON.stringify(
      {
        startup: x.startup,
        modules: x.modules,
        mem: x.mem,
        procs: x.procs,
        chromeNodes: x.chromeNodes,
        sheets: x.sheets,
      },
      null,
      1,
    ),
  );
} finally {
  cleanupSandboxes();
  try {
    Deno.removeSync(profile, { recursive: true });
  } catch { /* busy */ }
  await endGuard(guard);
}
