// SPDX-License-Identifier: MPL-2.0
//
// The packed Linux Hune started by its `hune` command (hune/linux/hune), in a
// temporary home, after its install.sh (CI, after hune/linux.ts):
//   - the profile is in ~/.hune and no ~/Hune is made;
//   - a program Hune starts gets neither MOZ_LEGACY_HOME nor
//     MOZ_APP_LAUNCHER;
//   - "Make default" makes Hune the default browser of that home.
//
//   deno run -A hune/linux-env-check.ts [--port 2828]

import * as path from "@std/path";
import { existsSync } from "@std/fs";
import { endGuard, isolatedEnv, launchHune, startGuard } from "./qa-sandbox.ts";
import { MarionetteClient } from "../tools/src/browser_connector.ts";

const ROOT = path.resolve(
  path.dirname(path.fromFileUrl(import.meta.url)),
  "..",
);
const dir = path.join(ROOT, "_dist", "hune-package", "linux", "Hune");
// Marionette's own default: the profile is Hune's default one, so no user.js.
const port = 2828;

const sandbox = isolatedEnv();
const home = sandbox.HOME;
const installed = new Deno.Command("sh", {
  args: [path.join(dir, "install.sh")],
  env: sandbox,
  stdout: "inherit",
  stderr: "inherit",
}).outputSync();
if (!installed.success) throw new Error("install.sh failed");

const guard = await startGuard();
const { child } = launchHune(path.join(dir, "hune"), {
  sandbox,
  args: ["--headless", "--marionette", "--no-remote"],
  env: {
    MOZ_CRASHREPORTER_DISABLE: "1",
    MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1",
  },
});

const seen: Record<string, unknown> = {};
const failures: string[] = [];
try {
  let m: MarionetteClient | undefined;
  for (let i = 0; i < 60 && !m; i++) {
    try {
      (await Deno.connect({ hostname: "127.0.0.1", port })).close();
      m = await MarionetteClient.connect(port);
    } catch {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  if (!m) throw new Error(`Marionette did not open port ${port}`);
  await m.setContext("chrome");
  // The window's start takes them out.
  for (let i = 0; i < 40; i++) {
    seen.launcher = await m.executeScript(
      'return Services.env.get("MOZ_APP_LAUNCHER");',
    );
    if (!seen.launcher) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  const childEnv = async (name: string) => {
    const out = path.join(home, name);
    await m.executeScript(
      `const sh = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
       sh.initWithPath("/bin/sh");
       const p = Cc["@mozilla.org/process/util;1"].createInstance(Ci.nsIProcess);
       p.init(sh);
       p.run(true, ["-c", 'env > "$0"', arguments[0]], 3);`,
      [out],
    );
    return Deno.readTextFileSync(out).split("\n");
  };
  const child1 = await childEnv("child-env.txt");
  seen.child = child1.filter((l) => /^(MOZ_|HUNE_|HOME=)/.test(l));
  if (!child1.includes(`HOME=${home}`)) {
    failures.push("the child's environment was not read");
  }
  for (const name of ["MOZ_LEGACY_HOME", "MOZ_APP_LAUNCHER"]) {
    if (child1.some((l) => l.startsWith(`${name}=`) && l !== `${name}=`)) {
      failures.push(`a program Hune starts gets ${name}`);
    }
  }
  // The control: what is in Gecko's environment does reach its programs.
  await m.executeScript('Services.env.set("HUNE_CONTROL", "1");');
  if (!(await childEnv("control-env.txt")).includes("HUNE_CONTROL=1")) {
    failures.push("control: a program does not get Gecko's environment");
  }
  seen.makeDefault = await m.executeScript(
    `return ChromeUtils.importESModule(
       "resource://hune-modules/HuneDefaultBrowser.sys.mjs",
     ).HuneDefaultBrowser.makeDefault();`,
  );
  if (seen.makeDefault !== "done") {
    failures.push(`makeDefault: ${seen.makeDefault}`);
  }
  const list = path.join(sandbox.XDG_CONFIG_HOME, "mimeapps.list");
  seen.mimeapps = existsSync(list) ? Deno.readTextFileSync(list) : "";
  if (
    !/^x-scheme-handler\/https=app\.hunebrowser\.Hune\.desktop/m.test(
      String(seen.mimeapps),
    )
  ) {
    failures.push("https does not open the installed desktop entry");
  }
  // Folders Gecko asks for later, now without MOZ_LEGACY_HOME.
  await m.executeScript(
    `for (const key of ["XREUserNativeManifests", "XREUSysExt", "UAppData"]) {
       try { Services.dirsvc.get(key, Ci.nsIFile); } catch {}
     }`,
  );
  await m.send("Marionette:Quit", {}).catch(() => {});
  await child.status;
} finally {
  try {
    child.kill();
  } catch { /* already gone */ }
}

if (!existsSync(path.join(home, ".hune", "profiles.ini"))) {
  failures.push("no profile in ~/.hune");
}
seen.home = [...Deno.readDirSync(home)].map((e) => e.name).sort();
if (existsSync(path.join(home, "Hune"))) failures.push("~/Hune was made");
console.log(JSON.stringify(seen, null, 2));
const touched = await endGuard(guard);
for (const f of failures) console.error(`[linux-env] FAILED: ${f}`);
if (touched || failures.length) Deno.exit(1);
console.log("[linux-env] OK");
Deno.exit(0);
