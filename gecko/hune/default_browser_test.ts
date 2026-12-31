// SPDX-License-Identifier: MPL-2.0
//
// "Make default" (hune/chrome/modules/HuneDefaultBrowser.sys.mjs, the very
// file Hune loads) opens Windows' Default apps page through the system's
// ms-settings: handler, never a program with the address as an argument
// (bugs-coeur B2: Explorer opened the install's hune\ folder). At launch the
// same module gives PDF and HTML files their document icons (#153).
//
//   deno test -A hune/default_browser_test.ts

import { assert, assertEquals, assertThrows } from "@std/assert";

type Launch = { scheme: string; action: unknown; ask: unknown; uri: string };

const DIR = "C:\\Users\\me\\AppData\\Local\\Programs\\Hune";
const EXE = `${DIR}\\hune.exe`;
const launched: Launch[] = [];
const created: string[] = [];
let registry: Record<string, string> = {};
/** Every registry write, and every SHChangeNotify call. */
const written: string[] = [];
const notified: unknown[][] = [];
/** SHChangeNotify throws. */
let notifyFails = false;
/** Files next to hune.exe. */
let files: string[] = [];

const Ci = {
  nsIWindowsRegKey: {
    ROOT_KEY_CURRENT_USER: "HKCU",
    ROOT_KEY_LOCAL_MACHINE: "HKLM",
    ACCESS_READ: 1,
    ACCESS_WRITE: 2,
  },
  nsIFile: {},
  nsIExternalProtocolService: {},
  nsIHandlerInfo: { useSystemDefault: 4 },
};

function regKey() {
  let at = "";
  let mode = 0;
  return {
    open(root: string, key: string, access: number) {
      mode = access;
      at = `${root}\\${key}`;
      if (!Object.keys(registry).some((k) => k.startsWith(at + "|"))) {
        throw new Error("no key");
      }
    },
    hasValue: (name: string) => `${at}|${name}` in registry,
    readStringValue: (name: string) => registry[`${at}|${name}`],
    writeStringValue(name: string, value: string) {
      if (mode !== Ci.nsIWindowsRegKey.ACCESS_WRITE) {
        throw new Error("read only");
      }
      registry[`${at}|${name}`] = value;
      written.push(at);
    },
    close() {},
  };
}

const Cc: Record<string, unknown> = new Proxy({}, {
  get(_t, id: string) {
    created.push(id);
    if (id === "@mozilla.org/browser/shell-service;1") {
      return {
        getService() {
          launcherRead = env.get("MOZ_APP_LAUNCHER") ?? "";
          return {};
        },
      };
    }
    if (id === "@mozilla.org/windows-registry-key;1") {
      return { createInstance: () => regKey() };
    }
    if (id === "@mozilla.org/uriloader/external-protocol-service;1") {
      return {
        getService: () => ({
          getProtocolHandlerInfo(scheme: string) {
            const info = {
              preferredAction: 0 as unknown,
              alwaysAskBeforeHandling: true as unknown,
              launchWithURI(uri: { spec: string }) {
                launched.push({
                  scheme,
                  action: info.preferredAction,
                  ask: info.alwaysAskBeforeHandling,
                  uri: uri.spec,
                });
              },
            };
            return info;
          },
        }),
      };
    }
    throw new Error(`unexpected component ${id}`);
  },
});

/** What the system outside Windows is asked, and the environment. */
const shellCalls: boolean[] = [];
const env = new Map<string, string>();
/** How the system answers: the call fails, and whether Hune then is default. */
const system = { fails: false, isDefault: true };
/** MOZ_APP_LAUNCHER as it was when the shell service was made. */
let launcherRead = "";
const observers: ((s: unknown, t: string, data: string) => void)[] = [];
const app = { platform: "win" };

Object.assign(globalThis, {
  Ci,
  Cc,
  ChromeUtils: {
    defineESModuleGetters(lazy: Record<string, unknown>) {
      lazy.AppConstants = app;
    },
    importESModule: () => ({
      ShellService: {
        setDefaultBrowser(forAllUsers: boolean) {
          shellCalls.push(forAllUsers);
          return system.fails
            ? Promise.reject(new Error("no"))
            : Promise.resolve();
        },
        isDefaultBrowser: () => system.isDefault,
      },
      ctypes: {
        open: () => ({
          declare: (name: string) => (...args: unknown[]) => {
            if (notifyFails) throw new Error("not told");
            notified.push([name, ...args]);
          },
          close() {},
        }),
      },
    }),
  },
  Services: {
    env: {
      exists: (name: string) => env.has(name),
      get: (name: string) => env.get(name) ?? "",
      set: (name: string, value: string) => env.set(name, value),
    },
    obs: {
      addObserver: (f: (s: unknown, t: string, data: string) => void) =>
        observers.push(f),
    },
    dirsvc: {
      get: () => ({
        path: EXE,
        get parent() {
          return {
            path: DIR,
            append(name: string) {
              this.path += `\\${name}`;
            },
            exists() {
              return files.includes(this.path);
            },
          };
        },
      }),
    },
    io: { newURI: (spec: string) => ({ spec }) },
  },
});

// Loaded after the stubs above, and not type-checked (it is browser code).
const MODULE = new URL(
  "./chrome/modules/HuneDefaultBrowser.sys.mjs",
  import.meta.url,
).href;
const { HuneDefaultBrowser, settingsAddress } = await import(MODULE);

function register(root: "HKCU" | "HKLM", exe = EXE) {
  const client = "Software\\Clients\\StartMenuInternet\\Hune";
  registry = {
    [`${root}\\Software\\RegisteredApplications|Hune`]:
      `${client}\\Capabilities`,
    [`${root}\\${client}\\shell\\open\\command|`]: `"${exe}"`,
  };
}

Deno.test("per-user install: Default apps on Hune's entry, by the system's handler", () => {
  register("HKCU");
  launched.length = 0;
  created.length = 0;
  HuneDefaultBrowser.openSettings();
  assertEquals(launched, [{
    scheme: "ms-settings",
    action: Ci.nsIHandlerInfo.useSystemDefault,
    ask: false,
    uri: "ms-settings:defaultapps?registeredAppUser=Hune",
  }]);
  // No program is started with the address as an argument (Explorer read
  // "Hune" after "=" as a folder next to hune.exe).
  assertEquals(created.includes("@mozilla.org/process/util;1"), false);
});

Deno.test("all-users install: the machine entry", () => {
  register("HKLM");
  launched.length = 0;
  HuneDefaultBrowser.openSettings();
  assertEquals(
    launched.map((l) => l.uri),
    ["ms-settings:defaultapps?registeredAppMachine=Hune"],
  );
});

Deno.test("a copy that is not the registered hune.exe opens nothing", () => {
  register("HKCU", "D:\\other\\hune.exe");
  launched.length = 0;
  assertThrows(() => HuneDefaultBrowser.openSettings());
  assertEquals(launched, []);
});

/** Runs `f` as on another system, with these environment variables. */
function on(platform: string, vars: string[], f: () => void) {
  app.platform = platform;
  vars.forEach((v) => env.set(v, "1"));
  shellCalls.length = 0;
  launched.length = 0;
  try {
    f();
  } finally {
    app.platform = "win";
    env.clear();
  }
}

Deno.test("#155 Linux and macOS: the system's shell service sets the default", () => {
  registry = {};
  for (const platform of ["linux", "macosx"]) {
    on(platform, [], () => {
      assertEquals(HuneDefaultBrowser.canMakeDefault(), true, platform);
      HuneDefaultBrowser.openSettings();
      assertEquals(shellCalls, [false], platform);
      assertEquals(launched, [], "no Windows address");
    });
  }
});

Deno.test("#155 Flatpak: the sandbox cannot set the default, and nothing pretends to", () => {
  on("linux", ["FLATPAK_ID"], () => {
    assertEquals(HuneDefaultBrowser.canMakeDefault(), false);
    assertThrows(() => HuneDefaultBrowser.openSettings(), Error, "system");
    assertEquals(shellCalls, []);
  });
});

Deno.test("#155 what came of it is told: done, asked, failed or impossible", async () => {
  const outcome = async (platform: string, vars: string[] = []) => {
    app.platform = platform;
    vars.forEach((v) => env.set(v, "1"));
    try {
      return await HuneDefaultBrowser.makeDefault();
    } finally {
      app.platform = "win";
      env.clear();
    }
  };
  try {
    registry = {};
    assertEquals(await outcome("linux"), "done");
    assertEquals(await outcome("macosx"), "asked");
    assertEquals(await outcome("linux", ["FLATPAK_ID"]), "impossible");
    assertEquals(await outcome("win"), "impossible");
    register("HKCU");
    assertEquals(await outcome("win"), "asked");
    system.isDefault = false;
    assertEquals(await outcome("linux"), "failed", "the system kept another");
    system.isDefault = true;
    system.fails = true;
    assertEquals(await outcome("linux"), "failed");
    assertEquals(await outcome("macosx"), "failed");
  } finally {
    system.fails = false;
    system.isDefault = true;
  }
});

Deno.test("#155 Linux: what the hune command set leaves the environment", () => {
  // The stub's XREExeF is in DIR, and its parent takes "\\hune".
  const command = `${DIR}\\hune`;
  env.set("MOZ_LEGACY_HOME", "1");
  env.set("HUNE_LEGACY_HOME", "1");
  env.set("MOZ_APP_LAUNCHER", command);
  app.platform = "linux";
  try {
    HuneDefaultBrowser.startup();
    assertEquals(launcherRead, command, "read by the shell service first");
    for (const name of ["MOZ_LEGACY_HOME", "MOZ_APP_LAUNCHER"]) {
      assertEquals(env.get(name), "", name);
    }
    observers.forEach((f) => f(null, "quit-application", "shutdown"));
    assertEquals(env.get("MOZ_LEGACY_HOME"), "");
    observers.forEach((f) => f(null, "quit-application", "restart"));
    assertEquals(env.get("MOZ_LEGACY_HOME"), "1", "back for the restart");
    assertEquals(env.get("MOZ_APP_LAUNCHER"), command);
  } finally {
    app.platform = "win";
    env.clear();
  }
});

Deno.test("#155 Windows: only a registered copy can, as before", () => {
  register("HKCU");
  assertEquals(HuneDefaultBrowser.canMakeDefault(), true);
  registry = {};
  assertEquals(HuneDefaultBrowser.canMakeDefault(), false);
});

Deno.test("the address is a Settings page, not a path", () => {
  for (const scope of ["user", "machine"]) {
    const a = settingsAddress(scope);
    assertEquals(a.startsWith("ms-settings:defaultapps?"), true);
    assertEquals(/[\\/]/.test(a), false);
  }
});

const icon = (root: string, type: string) =>
  `${root}\\Software\\Classes\\${type}\\DefaultIcon|`;

/** An install whose document icons are what 1.0.3's installer wrote. */
function installed103(root: "HKCU" | "HKLM", exe = EXE) {
  register(root, exe);
  registry[icon(root, "HuneHTML")] = `${exe},0`;
  registry[icon(root, "HunePDF")] = `${exe},0`;
  registry[icon(root, "HuneURL")] = `${exe},0`;
  files = [`${DIR}\\hune-html.ico`, `${DIR}\\hune-pdf.ico`];
  written.length = 0;
  notified.length = 0;
}

Deno.test("#153 from 1.0.3's keys, a launch gives PDF and HTML their icons and tells Windows once", () => {
  installed103("HKCU");
  HuneDefaultBrowser.fixFileIcons();
  assertEquals(registry[icon("HKCU", "HuneHTML")], `${DIR}\\hune-html.ico`);
  assertEquals(registry[icon("HKCU", "HunePDF")], `${DIR}\\hune-pdf.ico`);
  assertEquals(registry[icon("HKCU", "HuneURL")], `${EXE},0`, "links keep it");
  assertEquals(written.length, 2);
  assertEquals(notified, [["SHChangeNotify", 0x08000000, 0, null, null]]);
  // The next launch has nothing to do.
  HuneDefaultBrowser.fixFileIcons();
  assertEquals(written.length, 2);
  assertEquals(notified.length, 1);
});

Deno.test("#153 the line installer/smoke.ps1 waits for is logged only once Windows is told", () => {
  const lines: string[] = [];
  const info = console.info;
  console.info = (...args: unknown[]) => lines.push(args.join(" "));
  try {
    installed103("HKCU");
    notifyFails = true;
    assertThrows(() => HuneDefaultBrowser.fixFileIcons(), Error, "not told");
    assertEquals(lines, []);
    installed103("HKCU");
    notifyFails = false;
    HuneDefaultBrowser.fixFileIcons();
    assertEquals(notified.length, 1);
    assertEquals(lines, ["[hune-icons] document icons set, Windows told"]);
  } finally {
    notifyFails = false;
    console.info = info;
  }
});

Deno.test("#153 the launch writes what the installer writes", () => {
  const iss = Deno.readTextFileSync(
    new URL("./installer/hune.iss", import.meta.url),
  );
  installed103("HKCU");
  HuneDefaultBrowser.fixFileIcons();
  for (const type of ["HuneHTML", "HunePDF"]) {
    const value = registry[icon("HKCU", type)].replace(DIR, "{app}");
    assert(
      iss.includes(
        `"Software\\Classes\\${type}\\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "${value}"`,
      ),
      type,
    );
  }
});

Deno.test("#153 an install for all users, another copy, a picked icon and a missing file stay as they are", () => {
  const untouched = (why: string) => {
    const before = { ...registry };
    HuneDefaultBrowser.fixFileIcons();
    assertEquals(registry, before, why);
    assertEquals([written, notified], [[], []], why);
  };
  installed103("HKLM");
  untouched("all users");
  installed103("HKCU", "D:\\other\\hune.exe");
  untouched("this copy is not the registered one");
  installed103("HKCU");
  registry = {};
  untouched("a portable copy: no key is made");
  installed103("HKCU");
  registry[icon("HKCU", "HuneHTML")] = "D:\\icons\\mine.ico";
  registry[icon("HKCU", "HunePDF")] = "D:\\other\\hune.exe,0";
  untouched("not the value Hune's installer wrote for this folder");
  installed103("HKCU");
  files = [];
  untouched("no icon file to point at");
});
