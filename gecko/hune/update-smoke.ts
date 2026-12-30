// SPDX-License-Identifier: MPL-2.0
//
// Update test of a release (docs/releases.md, "How a release is made"):
// the previous release (N-1), unpacked in a scratch folder, updates itself
// to this one (N) from a local copy of the update server, as people's
// copies will from dl.hunebrowser.app. Windows only (the install script is
// a cmd script).
//
//   deno run -A hune/update-smoke.ts --old <N-1 folder with hune.exe>
//       --tree <update server tree: hune-release.json, zip, list, files/>
//       --version <N> [--work <scratch folder>] [--port 2830] [--serve 8790]
//
// The manifest in the tree must be signed with the key N-1 carries (the
// release key): N-1 refuses anything else. The profile's rollout draw is
// set to 1, so a release starting at any share from 1 % is taken. Steps: serve the tree on
// 127.0.0.1, start N-1 headless with hune.update.baseUrl pointing at it,
// wait until its updater says "ready" (it is told yes when it asks before
// downloading; manifest, signature, download or staged files checked),
// press "restart to update" through Marionette, wait for N-1 to quit and
// the install script to swap the folder, then check
// that the folder is N (HUNE-BUILD.txt), that no Hune.old or Hune.update is
// left, and, when the restarted Hune answers on Marionette, that it reports
// version N, says "update installed" (a console API line: read from
// nsIConsoleAPIStorage, where the module's console.info lands, not from
// nsIConsoleService) and asks the server for the manifest again: its
// updater is alive and will find the next release.
//
// --diag adds what the restarted Hune knows to result.json: its updater
// state, whether the module is loaded, its hune-update folder, its
// hune.update.* prefs, every console line naming Hune, and the server's
// requests with their times. --next <signed manifest> (with --diag): the
// server then serves that manifest (a later version, signed with the key
// N carries) and the restarted Hune, asked to check again, must get ready
// for it: the proof that the update after this one works.
//
// Writes _dist/hune-update-smoke/result.json.

import * as path from "@std/path";
import { copySync, existsSync } from "@std/fs";
import { MarionetteClient } from "../tools/src/browser_connector.ts";
import { endGuard, launchHune, startGuard } from "./qa-sandbox.ts";

const ROOT = path.resolve(
  path.dirname(path.fromFileUrl(import.meta.url)),
  "..",
);
const OUT = path.join(ROOT, "_dist", "hune-update-smoke");

function arg(name: string, fallback?: string): string {
  const i = Deno.args.indexOf(name);
  const value = i >= 0 ? Deno.args[i + 1] : fallback;
  if (value === undefined) {
    console.error(
      "usage: update-smoke.ts --old <folder> --tree <folder> --version <N> [--work <folder>] [--port 2830] [--serve 8790] [--diag [--next <signed manifest>]]",
    );
    Deno.exit(2);
  }
  return value;
}

const oldDir = path.resolve(arg("--old"));
const tree = path.resolve(arg("--tree"));
const version = arg("--version");
const port = Number(arg("--port", "2830"));
const servePort = Number(arg("--serve", "8790"));
const work = path.resolve(
  arg("--work", Deno.makeTempDirSync({ prefix: "hune-update-smoke-" })),
);
const diag = Deno.args.includes("--diag");
const next = diag && Deno.args.includes("--next")
  ? path.resolve(arg("--next"))
  : "";

if (Deno.build.os !== "windows") {
  console.error("[update-smoke] Windows only");
  Deno.exit(2);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function until<T>(
  fn: () => Promise<T> | T,
  ok: (v: T) => boolean,
  seconds: number,
): Promise<T> {
  const end = Date.now() + seconds * 1000;
  let last = await fn();
  while (!ok(last) && Date.now() < end) {
    await sleep(1000);
    last = await fn();
  }
  return last;
}

async function portOpen(): Promise<boolean> {
  try {
    (await Deno.connect({ hostname: "127.0.0.1", port })).close();
    return true;
  } catch {
    return false;
  }
}

/** The local update server: the tree's files, nothing outside it. */
const started = Date.now();
const requests: string[] = [];
/** Seconds since the start, per request (--diag). */
const requestLog: { at: number; path: string }[] = [];
/** --next: the manifest served once the restarted Hune has been checked. */
let manifestFile = path.join(tree, "hune-release.json");
const server = Deno.serve(
  { hostname: "127.0.0.1", port: servePort, onListen: () => {} },
  async (req) => {
    const rel = decodeURIComponent(new URL(req.url).pathname).replace(
      /^\/+/,
      "",
    );
    requests.push(rel);
    requestLog.push({ at: (Date.now() - started) / 1000, path: rel });
    if (!rel || rel.split("/").some((p) => p === ".." || p === ".")) {
      return new Response("not found", { status: 404 });
    }
    try {
      const file = rel === "hune-release.json"
        ? manifestFile
        : path.join(tree, ...rel.split("/"));
      const size = Deno.statSync(file).size;
      const f = await Deno.open(file);
      return new Response(f.readable, {
        headers: { "content-length": String(size) },
      });
    } catch {
      return new Response("not found", { status: 404 });
    }
  },
);

const install = path.join(work, "Hune");
const profile = path.join(work, "profile");
Deno.mkdirSync(work, { recursive: true });
if (existsSync(install)) Deno.removeSync(install, { recursive: true });
copySync(oldDir, install);
Deno.mkdirSync(profile, { recursive: true });
Deno.writeTextFileSync(
  path.join(profile, "user.js"),
  [
    `user_pref("marionette.port", ${port});`,
    `user_pref("hune.update.baseUrl", "http://127.0.0.1:${servePort}/");`,
    // Drawn first in a staged rollout: any share from 1 % takes it.
    `user_pref("hune.update.rolloutDraw", "${version}:1");`,
    "",
  ].join("\n"),
);

// Inherited by the install script and the Hune it starts again, so the
// restarted Hune is headless and answers on Marionette too.
const env: Record<string, string> = {
  MOZ_CRASHREPORTER_DISABLE: "1",
  MOZ_HEADLESS: "1",
  MOZ_MARIONETTE: "1",
  MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1",
};

const UPDATE =
  'ChromeUtils.importESModule("resource://hune-modules/HuneUpdate.sys.mjs").HuneUpdate';
const BUILD =
  'ChromeUtils.importESModule("resource://hune-modules/HuneBuild.mjs")';
// The module's console.info/warn/error lines are console API events
// (nsIConsoleAPIStorage); nsIConsoleService holds script errors only.
const consoleLines = (needle: string) => `
  return [
    ...Services.console.getMessageArray()
      .map(e => e.message || e.errorMessage || ""),
    ...Cc["@mozilla.org/consoleAPI-storage;1"]
      .getService(Ci.nsIConsoleAPIStorage).getEvents()
      .map(e => (e.arguments || []).map(String).join(" ")),
  ].filter(m => ${needle});
`;
const UPDATE_LINES = consoleLines('m.includes("[hune-update]")');
const DIAG = `return (async () => {
  const url = "resource://hune-modules/HuneUpdate.sys.mjs";
  let loaded = null;
  try { loaded = Cu.isESModuleLoaded(url); } catch (e) { loaded = String(e); }
  const dir = PathUtils.join(PathUtils.profileDir, "hune-update");
  let folder;
  try {
    folder = (await IOUtils.getChildren(dir)).map(p => PathUtils.filename(p));
  } catch (e) { folder = String(e); }
  let installLog = null;
  try {
    installLog = await IOUtils.readUTF8(PathUtils.join(dir, "install.log"));
  } catch (e) { installLog = String(e); }
  const prefs = {};
  for (const n of Services.prefs.getChildList("hune.update.")) {
    const t = Services.prefs.getPrefType(n);
    prefs[n] = t === 32 ? Services.prefs.getStringPref(n)
      : t === 64 ? Services.prefs.getIntPref(n)
      : t === 128 ? Services.prefs.getBoolPref(n) : null;
  }
  const state = ChromeUtils.importESModule(url).HuneUpdate.state;
  // Apart, to show where the module's lines land.
  const consoleService = Services.console.getMessageArray()
    .map(e => e.message || e.errorMessage || "").filter(m => /hune/i.test(m));
  const consoleApi = Cc["@mozilla.org/consoleAPI-storage;1"]
    .getService(Ci.nsIConsoleAPIStorage).getEvents()
    .map(e => (e.arguments || []).map(String).join(" "))
    .filter(m => /hune/i.test(m));
  return { loaded, folder, installLog, prefs, state, consoleService,
    consoleApi, appVersion: Services.appinfo.version };
})();`;

type State = { status: string; mode: string; version: string };

/**
 * The updater's state once it is ready or has failed. A release that asks
 * first ("offered", #132) gets the user's yes, once, as its card's
 * "Download and update" gives it.
 */
async function settled(m: MarionetteClient): Promise<State> {
  let asked = false;
  return await until(
    async () => {
      const s = await m.executeScript(`return ${UPDATE}.state;`) as State;
      if (s.status === "offered" && !asked) {
        asked = true;
        await m.executeScript(`${UPDATE}.accept(); return true;`);
      }
      return s;
    },
    (s) => s.status === "ready" || s.status === "failed",
    300,
  );
}

const steps: Record<string, unknown> = {};
let failure = "";
const guard = await startGuard();
const { child } = launchHune(path.join(install, "hune.exe"), {
  args: ["--headless", "--marionette", "--no-remote", "-profile", profile],
  env,
});
let oldExited = false;
const exited = child.status.then((s) => {
  oldExited = true;
  return s;
});

function buildLine(): string {
  try {
    return Deno.readTextFileSync(path.join(install, "HUNE-BUILD.txt"))
      .split("\n")[0].trim();
  } catch {
    return "";
  }
}

try {
  steps.before = buildLine();
  if (!(await until(portOpen, Boolean, 90))) {
    throw new Error(`N-1 did not open Marionette on ${port}`);
  }
  const m = await MarionetteClient.connect(port);
  await m.setContext("chrome");
  steps.from = await m.executeScript(`return ${BUILD}.VERSION;`);
  // The check runs once the browser is idle after startup.
  const state = await settled(m);
  steps.state = { status: state.status, mode: state.mode, to: state.version };
  if (state.status !== "ready" || state.version !== version) {
    steps.console = await m.executeScript(UPDATE_LINES);
    throw new Error(
      `N-1's updater is "${state.status}" for "${state.version}", not ready for ${version}`,
    );
  }
  try {
    await m.executeScript(`${UPDATE}.restartToUpdate(); return true;`);
  } catch { /* the connection closes as Hune quits */ }

  const quit = await until(() => oldExited, Boolean, 120);
  if (!quit) throw new Error("N-1 did not quit after restart to update");
  // Requests from here on come from the install script's Hune.
  const quitAt = requests.length;

  // The install script's report, read before the new Hune reads and
  // deletes it (reportLastInstall).
  const installLog = path.join(profile, "hune-update", "install.log");
  const swapped = await until(
    () => {
      try {
        steps.installLog = Deno.readTextFileSync(installLog).trim()
          .split(/\r?\n/);
      } catch { /* not written yet, or already read */ }
      return {
        line: buildLine(),
        leftovers: ["Hune.old", "Hune.update"].filter((d) =>
          existsSync(path.join(work, d))
        ),
      };
    },
    (s) => s.line.startsWith(`Hune ${version} `) && !s.leftovers.length,
    300,
  );
  steps.after = swapped.line;
  steps.leftovers = swapped.leftovers;
  if (!swapped.line.startsWith(`Hune ${version} `)) {
    throw new Error(`the install folder is still "${swapped.line}"`);
  }
  if (swapped.leftovers.length) {
    throw new Error(`left behind: ${swapped.leftovers.join(", ")}`);
  }

  // The restarted Hune: same profile, so the same Marionette port.
  if (await until(portOpen, Boolean, 90)) {
    const n = await MarionetteClient.connect(port);
    await n.setContext("chrome");
    steps.restartedVersion = await n.executeScript(`return ${BUILD}.VERSION;`);
    // Its own check, once idle after startup: the install script's report
    // first, then the manifest asked again (up to date: it is N).
    const checkedAgain = () =>
      requests.slice(quitAt).includes("hune-release.json");
    const lines = await until(
      () => n.executeScript(UPDATE_LINES) as Promise<string[]>,
      (l) =>
        l.some((x) => x.includes("update installed")) &&
        l.some((x) => x.includes("is up to date")) && checkedAgain(),
      180,
    );
    steps.restartedConsole = lines;
    steps.restartedState = await n.executeScript(`return ${UPDATE}.state;`);
    steps.manifestAfterRestart = checkedAgain();
    if (diag) steps.diag = await n.executeScript(DIAG);
    if (next && checkedAgain()) {
      // The release after this one: served now, found by a new check.
      manifestFile = next;
      const want = JSON.parse(Deno.readTextFileSync(next)).version;
      await n.executeScript(`${UPDATE}.check(); return true;`);
      const s = await settled(n);
      steps.next = {
        want,
        status: s.status,
        mode: s.mode,
        version: s.version,
        console: (await n.executeScript(UPDATE_LINES) as string[]).slice(-6),
      };
      if (s.status !== "ready" || s.version !== want) {
        failure = `the updated Hune did not get ready for ${want}: ${s.status}`;
      }
    }
    try {
      await n.send("Marionette:Quit", { flags: ["eAttemptQuit"] });
    } catch { /* closes as it quits */ }
    if (steps.restartedVersion !== version) {
      throw new Error(`the restarted Hune says ${steps.restartedVersion}`);
    }
    if (!lines.some((x) => x.includes("update installed"))) {
      throw new Error('the restarted Hune did not say "update installed"');
    }
    if (!checkedAgain()) {
      throw new Error(
        "the restarted Hune did not ask for the manifest again: its updater is not running",
      );
    }
    if (!lines.some((x) => x.includes("is up to date"))) {
      throw new Error(
        `the restarted Hune's check did not end "up to date": ${
          JSON.stringify(steps.restartedState)
        }`,
      );
    }
    if (failure) throw new Error(failure);
  } else {
    // The folder is checked above; this only means the restarted Hune
    // could not be asked (see the warning in result.json).
    steps.warning = "the restarted Hune did not answer on Marionette";
  }
} catch (e) {
  failure = e instanceof Error ? e.message : String(e);
}

if (!oldExited) {
  try {
    child.kill();
  } catch { /* gone */ }
}
await Promise.race([exited, sleep(30_000)]);
await sleep(5000);
// The restarted Hune is not this script's child: stop the ones of the scratch
// folder, never another Hune of the PC (the user's own, another check's).
await new Deno.Command("powershell", {
  args: [
    "-NoProfile",
    "-Command",
    `Get-Process hune -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith('${
      path.join(install, path.SEPARATOR).replaceAll("'", "''")
    }', 'OrdinalIgnoreCase') } | Stop-Process -Force`,
  ],
  stdout: "null",
  stderr: "null",
}).output();
await server.shutdown();

const counts = {
  manifest: requests.filter((r) => r === "hune-release.json").length,
  list: requests.filter((r) => r.endsWith("-files.json.gz")).length,
  files: requests.filter((r) => r.startsWith("files/")).length,
  zip: requests.filter((r) => r.endsWith("-portable.zip")).length,
};
const result = {
  version,
  seconds: (Date.now() - started) / 1000,
  steps,
  requests: counts,
  ...(diag ? { requestLog } : {}),
  failure,
};
Deno.mkdirSync(OUT, { recursive: true });
Deno.writeTextFileSync(
  path.join(OUT, "result.json"),
  JSON.stringify(result, null, 2),
);
console.log(JSON.stringify(result, null, 2));
console.log(
  `[update-smoke] ${failure ? `FAILED: ${failure}` : "OK"}; details in ${
    path.relative(ROOT, OUT)
  }/result.json`,
);
Deno.exit((await endGuard(guard)) || (failure ? 1 : 0));
