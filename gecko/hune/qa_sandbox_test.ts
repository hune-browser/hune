// SPDX-License-Identifier: MPL-2.0
//
// Tests of v0.9 phase 0: QA, the bench and every script that starts a
// browser never touch real folders; the report reads one run only; the new
// tab address is judged by its URL.
//
//   deno test -A hune/qa_sandbox_test.ts

import { assert, assertEquals } from "@std/assert";
import * as path from "@std/path";
import { mergeReport } from "./qa.ts";
import { badNewTabUrl } from "./qa-startup.ts";
import {
  changedPaths,
  cleanupSandboxes,
  fingerprint,
  guardRealFolders,
  isolatedEnv,
  launchHune,
  realFolders,
  RealFoldersTouched,
  startGuard,
} from "./qa-sandbox.ts";

Deno.test("report ignores files an earlier run left in the folder (N7)", () => {
  const dir = Deno.makeTempDirSync();
  try {
    const result = (check: string) =>
      JSON.stringify({
        check,
        ok: false,
        seconds: 1,
        details: {},
        findings: [{ check, what: "x", error: "x", severity: "cosmetic" }],
      });
    Deno.writeTextFileSync(path.join(dir, "step-old.json"), result("old"));
    Deno.writeTextFileSync(path.join(dir, "qa-new.json"), result("new"));
    const old = new Date(Date.now() - 24 * 3600_000);
    Deno.utimeSync(path.join(dir, "step-old.json"), old, old);
    assertEquals(mergeReport(dir).checks.map((c) => c.check), ["new"]);
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test("a new tab address is Hune's page or a reason why not (CA-01)", () => {
  assertEquals(badNewTabUrl("about:newtab"), "");
  assertEquals(badNewTabUrl("chrome://hune-pages/content/newtab.html"), "");
  assert(badNewTabUrl("http://localhost:5186/"));
  assert(badNewTabUrl("about:neterror?e=connectionFailure"));
  assert(badNewTabUrl("about:blank"));
});

Deno.test("a sandbox moves every folder a browser reads, and is deleted at the end", () => {
  const env = isolatedEnv();
  const tmpRoot = path.dirname(path.resolve(Deno.makeTempDirSync()));
  for (
    const key of [
      "USERPROFILE",
      "APPDATA",
      "LOCALAPPDATA",
      "HOME",
      "TEMP",
      "TMP",
    ]
  ) {
    assert(
      path.resolve(env[key]).startsWith(tmpRoot),
      `${key} is outside the temp folder`,
    );
  }
  assert(env.APPDATA !== Deno.env.get("APPDATA"));
  assert(env.USERPROFILE !== Deno.env.get("USERPROFILE"));
  assert(Deno.statSync(env.APPDATA).isDirectory);
  Deno.writeTextFileSync(path.join(env.TEMP, "fixture.txt"), "x");
  cleanupSandboxes();
  assertEquals(
    (() => {
      try {
        Deno.statSync(env.HOME);
        return true;
      } catch {
        return false;
      }
    })(),
    false,
  );
});

const printsNothing = () =>
  ({
    status: Promise.resolve({ success: true, code: 0, signal: null }),
    stdout: ReadableStream.from([]),
    stderr: ReadableStream.from([]),
  }) as unknown as Deno.ChildProcess;

Deno.test("launchHune: the browser gets the sandbox, and the caller cannot undo it", () => {
  let seen: Deno.CommandOptions | undefined;
  let exe = "";
  const { sandbox } = launchHune(
    "C:/x/hune.exe",
    {
      args: ["--headless"],
      env: {
        APPDATA: "C:/Users/someone/AppData/Roaming",
        USERPROFILE: "C:/Users/someone",
        MOZ_HEADLESS: "1",
      },
    },
    (e, o) => {
      exe = e;
      seen = o;
      return printsNothing();
    },
  );
  try {
    assertEquals(exe, "C:/x/hune.exe");
    assertEquals(seen?.args, ["--headless"]);
    assertEquals(seen?.env?.MOZ_HEADLESS, "1");
    for (
      const key of ["APPDATA", "LOCALAPPDATA", "USERPROFILE", "HOME", "TEMP"]
    ) {
      assertEquals(seen?.env?.[key], sandbox[key], key);
    }
    assert(sandbox.APPDATA !== "C:/Users/someone/AppData/Roaming");
    assertEquals([seen?.stdout, seen?.stderr], ["piped", "piped"]);
  } finally {
    cleanupSandboxes();
  }
});

// The null device here made about 1 start in 70 on the CI a browser with no
// content process (#398).
Deno.test({
  name: "launchHune: the browser's standard output and error are pipes",
  ignore: Deno.build.os !== "windows",
  fn: async () => {
    // The started program's exit code: GetFileType of both, 3 for a pipe.
    const program = `const k = Deno.dlopen("kernel32.dll", {
      GetStdHandle: { parameters: ["i32"], result: "usize" },
      GetFileType: { parameters: ["usize"], result: "u32" },
    }).symbols;
    const type = (n) => k.GetFileType(k.GetStdHandle(n));
    Deno.exit(10 * type(-11) + type(-12));`;
    try {
      const { child } = launchHune(Deno.execPath(), {
        args: ["eval", program],
      });
      assertEquals((await child.status).code, 33);
    } finally {
      cleanupSandboxes();
    }
  },
});

Deno.test("launchHune: an existing sandbox is reused", () => {
  const env = isolatedEnv();
  try {
    let seen: Deno.CommandOptions | undefined;
    const { sandbox } = launchHune(
      "hune",
      { args: [], sandbox: env },
      (_e, o) => {
        seen = o;
        return printsNothing();
      },
    );
    assertEquals(sandbox, env);
    assertEquals(seen?.env?.HOME, env.HOME);
  } finally {
    cleanupSandboxes();
  }
});

/** Every `new Deno.Command(` in hune/*.ts, with its first argument. */
function commands(): Array<{ file: string; arg: string }> {
  const dir = new URL("./", import.meta.url);
  const out: Array<{ file: string; arg: string }> = [];
  for (const e of Deno.readDirSync(dir)) {
    if (!e.isFile || !e.name.endsWith(".ts") || e.name.endsWith("_test.ts")) {
      continue;
    }
    const src = Deno.readTextFileSync(new URL(e.name, dir));
    for (const m of src.matchAll(/new Deno\.Command\(\s*([^,\n]+?)\s*,/g)) {
      out.push({ file: e.name, arg: m[1] });
    }
  }
  return out;
}

/**
 * Programs hune/*.ts may start without the sandbox, with the reason. Starting
 * a browser is not on the list: it goes through `launchHune`.
 */
const NOT_A_BROWSER: Record<string, Record<string, string>> = {
  "autotest.ts": {
    "Deno.execPath()":
      "runs the phase scripts, which start browsers through launchHune",
    "cmd":
      "exec(): powershell, reg, tar, taskkill, tasklist, shutdown, the setup and its uninstaller; refuses a browser",
  },
  "bench-browsers.ts": {
    '"powershell"': "reads processes, memory and file versions",
    '"reg"': "reads the App Paths of installed browsers",
    '"taskkill"':
      "stops the bench's own browser processes (its pid tree, never others)",
  },
  "check.ts": {
    "Deno.execPath()": "runs deno tests",
    '"git"': "lists the changed files (--fast)",
  },
  "compare.ts": { '"powershell"': "reads a file version" },
  "flaky-ledger.ts": {
    '"gh"': "reads the CI artifacts, opens the issues of flaky checks",
  },
  "health-gate.ts": {
    '"git"': "lists the paths of the commit (a sparse checkout)",
  },
  "installer.ts": { "iscc": "Inno Setup compiler" },
  "measure.ts": { '"powershell"': "reads a file version and processes" },
  "migrate-profile.ts": {
    '"tasklist"': "looks for running browsers",
    '"ps"': "same",
  },
  "notes.ts": { '"git"': "git" },
  "omni.ts": { "cmd": "zip or tar" },
  "qa-affected.ts": { '"git"': "reads the diff and the history" },
  "qa-import-history.ts": {
    "Deno.execPath()":
      "a second deno process that only holds a lock on a fixture database",
  },
  "package.ts": {
    "cmd": "build tools",
    '"git"': "git",
    '"unzip"': "unpacks the macOS runtime omni.ja archives",
  },
  "smoke.ts": { '"ps"': "lists processes to find Hune's content process" },
  "perfmon.ts": {
    '"powershell"':
      "measures processes, and starts the bench browsers in their own temporary APPDATA, LOCALAPPDATA and USERPROFILE (isolatedEnv)",
    "cmd": "build tools",
    '"taskkill"': "stops the bench browsers",
  },
  "prefcheck.ts": { '"deno"': "runs deno" },
  "perf-endurance.ts": {
    '"powershell"':
      "reads the handle count of the bench browser's processes and the machine's load",
  },
  "qa-packs.ts": { '"pwsh"': "lists loaded DLLs" },
  "qa-rc13.ts": {
    '"powershell"': "moves and clicks the cursor (user32), CI runner only",
  },
  "qa-rc14.ts": {
    '"powershell"':
      "drags with the cursor (user32) and reads the screen, CI runner only",
  },
  "qa-rc18.ts": {
    '"powershell"':
      "moves and clicks the cursor, turns the wheel with Ctrl (user32), CI runner only",
  },
  "qa-video.ts": {
    '"where"': "finds ffmpeg",
    '"choco"': "installs ffmpeg on the CI runner when it is missing",
    ffmpeg: "records the CI runner's screen (gdigrab), never a browser",
    ffprobe: "reads the grab times of a clip",
    '"powershell"':
      "sets the CI runner's screen mode, reads the window's frame, moves and clicks the cursor and types (user32), CI runner only",
  },
  "qa-rc19.ts": {
    '"powershell"':
      "reads the icons Windows holds for Hune's windows (user32), CI runner only",
  },
  "qa-click.ts": {
    '"powershell"':
      "moves and clicks the cursor, turns the wheel with Ctrl, reads the double-click time (user32), CI runner only",
  },
  "qa-105bugs.ts": {
    '"powershell"': "screen capture, popups included (CI runner only)",
  },
  "qa-sandbox.ts": {
    '"tasklist"': "looks for the user's running browsers",
    '"ps"': "same",
    "exe": "launchHune itself",
  },
  "qa-session.ts": {
    "Deno.execPath()":
      "runs session-smoke.ts, which starts Hune through launchHune",
  },
  "qa-stream-upload.ts": {
    '"openssl"': "makes the certificate of the check's local HTTPS server",
  },
  "qa-system.ts": { "Deno.execPath()": "runs prefcheck.ts" },
  "qa-update.ts": {
    "cmd": "robocopy and tar: copies the build, rewrites its omni.ja",
    '"powershell"': "stops the updated Hune of the scratch copy",
  },
  "qa-upgrade.ts": { "tar": "unpacks the published release" },
  "qa-theme.ts": {
    '"powershell"':
      "reads the screen under the window, sets the CI runner's desktop colour",
  },
  "qa-sidebar.ts": { '"powershell"': "moves the cursor (CI runner only)" },
  "qa.ts": { "cmd[0]": "`qa.ts step`: CI steps that are not browsers" },
  "codemap.ts": { '"gh"': "lists open issues for the code map" },
  "codemap-health.ts": {
    '"gh"': "lists open issues for the code map",
    '"git"': "reads which commits changed the files of TOUCHED.md",
  },
  "release-cut.ts": { "cmd": "git, gh and deno (`deno task release`)" },
  "release-upload.ts": { '"aws"': "uploads to the R2 bucket" },
  "residue.ts": { "unpacker()": "tar or unzip, opens omni.ja to count names" },
  "sweep.ts": { "Deno.execPath()": "runs qa-explore.ts and qa-monkey.ts" },
  "update-smoke.ts": {
    '"powershell"': "stops the updated Hune of the scratch folder",
  },
  "upstream.ts": { '"git"': "git" },
  "visual.ts": { '"powershell"': "screen capture" },
};

Deno.test("no script starts a browser except through launchHune", () => {
  const unknown = commands().filter((c) =>
    !(c.arg in (NOT_A_BROWSER[c.file] ?? {}))
  );
  assertEquals(
    unknown,
    [],
    "start browsers with launchHune (hune/qa-sandbox.ts), or list the program in NOT_A_BROWSER with its reason",
  );
});

Deno.test("the scripts that start browsers use launchHune and guard the real folders", () => {
  for (
    const file of [
      "qa-core.ts",
      "bench-browsers.ts",
      "qa-system.ts",
      "qa-packs.ts",
      "session-smoke.ts",
      "measure.ts",
      "netlog.ts",
      "smoke.ts",
      "actors.ts",
      "compare.ts",
      "update-smoke.ts",
    ]
  ) {
    const src = Deno.readTextFileSync(new URL(`./${file}`, import.meta.url));
    assert(/launchHune\(/.test(src), `${file} does not use launchHune`);
  }
  for (
    const file of [
      "qa.ts",
      "visual.ts",
      "perfmon.ts",
      "bench-browsers.ts",
      "smoke.ts",
      "measure.ts",
      "netlog.ts",
      "session-smoke.ts",
      "actors.ts",
      "compare.ts",
      "update-smoke.ts",
    ]
  ) {
    const src = Deno.readTextFileSync(new URL(`./${file}`, import.meta.url));
    assert(/startGuard\(/.test(src), `${file} does not guard the real folders`);
  }
  const visual = Deno.readTextFileSync(new URL("./visual.ts", import.meta.url));
  assert(
    !/dirsvc\.get\("AppData"/.test(visual),
    "visual.ts must not read the real AppData",
  );
});

function fakeHome() {
  const root = Deno.makeTempDirSync({ prefix: "hune-fake-real-" });
  const roaming = path.join(root, "AppData", "Roaming");
  const local = path.join(root, "AppData", "Local");
  Deno.mkdirSync(roaming, { recursive: true });
  Deno.mkdirSync(local, { recursive: true });
  const folders = realFolders(
    (n) => n === "APPDATA" ? roaming : n === "LOCALAPPDATA" ? local : undefined,
    root,
  );
  return { root, roaming, local, folders };
}

Deno.test("the guard watches Hune, Zen, Firefox, Floorp, Chromium and ~/.zen, ~/.mozilla", () => {
  const { root, folders } = fakeHome();
  try {
    const all = [...folders.files, ...folders.dirs].map((p) =>
      p.replaceAll("\\", "/")
    );
    for (
      const part of [
        "Roaming/zen/profiles.ini",
        "Roaming/Mozilla/Firefox/installs.ini",
        "Roaming/Hune/profiles.ini",
        "Roaming/Floorp/profiles.ini",
        "Local/Google/Chrome/User Data/Local State",
        "Local/Mozilla/Firefox/Profiles",
        ".zen/profiles.ini",
        ".mozilla/firefox/profiles.ini",
      ]
    ) {
      assert(all.some((p) => p.endsWith(part)), `${part} is not watched`);
    }
  } finally {
    Deno.removeSync(root, { recursive: true });
  }
});

Deno.test("a run that rewrites a real profile list is caught, by content and by name", async () => {
  const { root, roaming, folders } = fakeHome();
  try {
    const zen = path.join(roaming, "zen");
    Deno.mkdirSync(zen);
    const ini = path.join(zen, "profiles.ini");
    Deno.writeTextFileSync(ini, "[Profile0]\nName=mine\n");
    const guard = await startGuard({
      folders,
      running: () => Promise.resolve(false),
    });
    // Same size and mtime-like cheating cannot hide a rewrite: content is hashed.
    Deno.writeTextFileSync(ini, "[Profile0]\nName=hand\n");
    const r = await guard.finish();
    assertEquals(r.mode, "full");
    assert(r.changed.includes(ini));
    const second = await startGuard({
      folders,
      running: () => Promise.resolve(false),
    });
    Deno.mkdirSync(path.join(zen, "Profiles"));
    Deno.mkdirSync(path.join(zen, "Profiles", "added"));
    assert(
      (await second.finish()).changed.includes(path.join(zen, "Profiles")),
    );
  } finally {
    Deno.removeSync(root, { recursive: true });
  }
});

Deno.test("with a real browser running, only the ini files are compared, and the report says so", async () => {
  const { root, roaming, folders } = fakeHome();
  try {
    const zen = path.join(roaming, "zen");
    Deno.mkdirSync(zen);
    const guard = await startGuard({
      folders,
      running: () => Promise.resolve(true),
    });
    Deno.mkdirSync(path.join(zen, "Profiles"), { recursive: true });
    Deno.writeTextFileSync(path.join(zen, "cache.bin"), "x");
    let r = await guard.finish();
    assertEquals(r.mode, "ini-only");
    assert(r.note.includes("only profile lists"));
    assertEquals(r.changed, []);
    const again = await startGuard({
      folders,
      running: () => Promise.resolve(true),
    });
    Deno.writeTextFileSync(path.join(zen, "profiles.ini"), "[Profile0]");
    r = await again.finish();
    assertEquals(r.changed, [path.join(zen, "profiles.ini")]);
  } finally {
    Deno.removeSync(root, { recursive: true });
  }
});

Deno.test("guardRealFolders throws when the run touched a real folder, and cleans the sandboxes", async () => {
  const { root, roaming, folders } = fakeHome();
  try {
    const sandbox = isolatedEnv();
    let threw: unknown;
    try {
      await guardRealFolders(() => {
        Deno.mkdirSync(path.join(roaming, "zen"));
        Deno.writeTextFileSync(
          path.join(roaming, "zen", "profiles.ini"),
          "[Profile0]",
        );
        return Promise.resolve();
      }, { folders, running: () => Promise.resolve(false) });
    } catch (e) {
      threw = e;
    }
    assert(threw instanceof RealFoldersTouched);
    assert(threw.result.changed.length > 0);
    assertEquals(
      (() => {
        try {
          Deno.statSync(sandbox.HOME);
          return true;
        } catch {
          return false;
        }
      })(),
      false,
    );
    const clean = await guardRealFolders(
      () => Promise.resolve("fine"),
      { folders, running: () => Promise.resolve(false) },
    );
    assertEquals(clean, "fine");
  } finally {
    Deno.removeSync(root, { recursive: true });
  }
});

Deno.test("changedPaths and fingerprint: a missing path is told apart from an empty one", () => {
  const dir = Deno.makeTempDirSync();
  try {
    const f = path.join(dir, "a.ini");
    const before = fingerprint([f]);
    assertEquals(before[f], "missing");
    Deno.writeTextFileSync(f, "");
    assertEquals(changedPaths(before, fingerprint([f])), [f]);
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});
