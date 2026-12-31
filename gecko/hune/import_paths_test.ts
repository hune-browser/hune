// SPDX-License-Identifier: MPL-2.0
//
// The real pages/import.js run against hand-made home folders: where it
// looks for other browsers on Linux and macOS. No real profile is read.
//
//   deno test -A hune/import_paths_test.ts

import { assert, assertEquals } from "@std/assert";
import * as path from "@std/path";
import * as core from "./chrome/modules/HuneImportCore.mjs";

const SOURCE = Deno.readTextFileSync(
  new URL("./chrome/pages/import.js", import.meta.url),
);

function write(file: string, text = "{}") {
  Deno.mkdirSync(path.dirname(file), { recursive: true });
  Deno.writeTextFileSync(file, text);
}

const stat = (p: string) => {
  try {
    return Deno.statSync(p);
  } catch (_) {
    return null;
  }
};

// Stands for Firefox's Chromium migrator: it reads the folder it was given.
class FakeMigrator {
  _chromeUserDataPath: string | null = null;
  showsManualPasswordImport = false;
  isSourceAvailable = () => Promise.resolve(true);
  getSourceProfiles = () =>
    Promise.resolve([{ id: "Default", name: "Default" }]);
  getMigrateData = () => {
    const dir = path.join(this._chromeUserDataPath!, "Default");
    return Promise.resolve(
      (stat(path.join(dir, "Bookmarks")) ? 1 : 0) |
        (stat(path.join(dir, "History")) ? 2 : 0),
    );
  };
}

// What getMigrator finds by itself: nothing unless a test says so.
function load(
  os: string,
  home: string,
  { native = null as FakeMigrator | null, Migrator = FakeMigrator } = {},
) {
  const globals = {
    Services: {
      appinfo: { OS: os },
      dirsvc: { get: () => ({ path: home }) },
      prefs: { getStringPref: (_: string, d: string) => d },
    },
    Ci: {},
    PathUtils: {
      join: path.join,
      filename: path.basename,
      profileDir: path.join(home, "own"),
    },
    IOUtils: {
      exists: (p: string) => Promise.resolve(Boolean(stat(p))),
      stat: (p: string) =>
        Promise.resolve({
          lastModified: Deno.statSync(p).mtime!.getTime(),
        }),
      getChildren: (p: string) =>
        Promise.resolve(
          [...Deno.readDirSync(p)].map((e) => path.join(p, e.name)),
        ),
      readUTF8: (p: string) => Deno.readTextFile(p),
      readJSON: async (p: string) => JSON.parse(await Deno.readTextFile(p)),
    },
    ChromeUtils: {
      importESModule: (uri: string) => {
        if (uri.endsWith("HuneImportCore.mjs")) return core;
        if (uri.endsWith("HuneFirstRun.sys.mjs")) return { MAX_TABS: 100 };
        if (uri.endsWith("ChromeProfileMigrator.sys.mjs")) {
          return {
            ChromeProfileMigrator: Migrator,
            ChromiumProfileMigrator: Migrator,
            BraveProfileMigrator: Migrator,
            ChromiumEdgeMigrator: Migrator,
            OperaProfileMigrator: Migrator,
            VivaldiProfileMigrator: Migrator,
          };
        }
        return {
          MigrationUtils: {
            availableMigratorKeys: [
              "chrome",
              "chromium",
              "brave",
              "chromium-edge",
              "opera",
              "vivaldi",
            ],
            getMigrator: (key: string) =>
              Promise.resolve(key === "chrome" ? native : null),
            resourceTypes: {
              BOOKMARKS: 1,
              HISTORY: 2,
              PASSWORDS: 4,
              FORMDATA: 8,
            },
          },
        };
      },
    },
  };
  const scope: Record<string, unknown> = {};
  new Function("globalThis", ...Object.keys(globals), SOURCE)(
    scope,
    ...Object.values(globals),
  );
  // deno-lint-ignore no-explicit-any
  return scope.HuneImport as any;
}

async function withHome(fn: (home: string) => Promise<void>) {
  const home = Deno.makeTempDirSync({ prefix: "hune-paths-" });
  try {
    await fn(home);
  } finally {
    Deno.removeSync(home, { recursive: true });
  }
}

function chromium(root: string) {
  write(path.join(root, "Local State"));
  write(path.join(root, "Default", "Bookmarks"));
  write(path.join(root, "Default", "History"), "");
}

const CASES = [
  ["chrome", ".config/google-chrome"],
  ["chrome", ".var/app/com.google.Chrome/config/google-chrome"],
  ["chromium", "snap/chromium/common/chromium"],
  ["chromium", ".var/app/org.chromium.Chromium/config/chromium"],
  ["brave", "snap/brave/current/.config/BraveSoftware/Brave-Browser"],
  [
    "brave",
    ".var/app/com.brave.Browser/config/BraveSoftware/Brave-Browser",
  ],
  ["chromium-edge", ".var/app/com.microsoft.Edge/config/microsoft-edge"],
  ["opera", "snap/opera/current/.config/opera"],
  ["opera", ".var/app/com.opera.Opera/config/opera"],
  ["vivaldi", "snap/vivaldi/current/.config/vivaldi"],
  ["vivaldi", ".var/app/com.vivaldi.Vivaldi/config/vivaldi"],
];

for (const [key, rel] of CASES) {
  Deno.test(`CA-15 : ${key} is found in ${rel}`, () =>
    withHome(async (home) => {
      chromium(path.join(home, ...rel.split("/")));
      const found = await load("Linux", home).chromiumSources();
      assertEquals(found.map((s: { key: string }) => s.key), [key]);
      assertEquals(
        found[0].migrator._chromeUserDataPath,
        path.join(home, ...rel.split("/")),
      );
      const { kinds } = found[0].profiles[0];
      assertEquals(kinds, ["bookmarks", "history", "passwords"]);
      assert(found[0].profiles[0].csvPasswords);
      // CA-16: the page says the sign-ins stay behind off Windows.
      assert(
        core.importCapabilities(key, kinds, true).cannot.includes("cookies"),
      );
    }));
}

Deno.test("CA-15 : of two installs, the one used last is read", () =>
  withHome(async (home) => {
    const native = path.join(home, ".config", "google-chrome");
    const flatpak = path.join(
      home,
      ".var/app/com.google.Chrome/config/google-chrome",
    );
    chromium(native);
    chromium(flatpak);
    Deno.utimeSync(path.join(native, "Local State"), 1000, 1000);
    const [source] = await load("Linux", home).chromiumSources();
    assertEquals(source.migrator._chromeUserDataPath, flatpak);
  }));

Deno.test("CA-15 : a chosen folder that cannot be read never falls back to another install", () =>
  withHome(async (home) => {
    chromium(path.join(home, ".config", "google-chrome"));
    class Unavailable extends FakeMigrator {
      override isSourceAvailable = () => Promise.resolve(false);
    }
    const found = await load("Linux", home, {
      native: new FakeMigrator(),
      Migrator: Unavailable,
    }).chromiumSources();
    assertEquals(found, []);
  }));

Deno.test("CA-14 : on macOS, a Chromium browser's passwords come through a CSV file", () =>
  withHome(async (home) => {
    const native = new FakeMigrator();
    native._chromeUserDataPath = path.join(
      home,
      "Library/Application Support/Google/Chrome",
    );
    chromium(native._chromeUserDataPath);
    // The migrator offers them itself (Keychain); Hune still asks for a file.
    const bits = await native.getMigrateData();
    native.getMigrateData = () => Promise.resolve(bits | 4);
    const [source] = await load("Darwin", home, { native }).chromiumSources();
    const [profile] = source.profiles;
    assert(profile.kinds.includes("passwords"));
    assertEquals(profile.csvPasswords, true);
  }));

for (
  const [os, rel, key = "firefox"] of [
    ["Linux", ".mozilla/firefox"],
    ["Linux", "snap/firefox/common/.mozilla/firefox"],
    ["Linux", ".var/app/org.mozilla.firefox/.mozilla/firefox"],
    ["Linux", ".var/app/org.mozilla.firefox/config/mozilla/firefox"],
    ["Darwin", "Library/Application Support/Firefox"],
    ["Linux", ".var/app/net.waterfox.waterfox/.waterfox", "waterfox"],
  ]
) {
  Deno.test(`CA-14 : on ${os}, ${key} is found in ${rel}`, () =>
    withHome(async (home) => {
      const root = path.join(home, ...rel.split("/"));
      write(
        path.join(root, "profiles.ini"),
        "[Profile0]\nName=test\nIsRelative=1\nPath=p\n",
      );
      write(path.join(root, "p", "places.sqlite"), "");
      const found = await load(os, home).geckoSources();
      assertEquals(found.map((s: { key: string }) => s.key), [key]);
      assertEquals(found[0].profiles[0].kinds, ["bookmarks", "history"]);
    }));
}
