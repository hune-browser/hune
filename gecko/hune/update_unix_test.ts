// SPDX-License-Identifier: MPL-2.0
//
// The install script of Linux and macOS (UNIX_INSTALL_SCRIPT), run by
// /bin/sh on real folders with hand-made apps: a tarball on Linux, a signed
// bundle in a zip on macOS. Runs on those two systems (the CI checks on
// Ubuntu and the macOS job); Windows has its own in update_test.ts.
//
//   deno test -A hune/update_unix_test.ts

import { assert, assertEquals } from "@std/assert";
import { encodeHex } from "@std/encoding/hex";
import { UNIX_INSTALL_SCRIPT } from "./chrome/modules/HuneUpdateCore.mjs";
import { writeFileList } from "./files-list.ts";

const MAC = Deno.build.os === "darwin";
const OS = MAC ? "macos" : "linux";
const APP = MAC ? "Hune.app" : "Hune";
const BIN = MAC ? "Contents/MacOS" : ".";

async function sh(cwd: string, command: string, ...args: string[]) {
  const out = await new Deno.Command(command, { args, cwd }).output();
  assert(out.success, `${command}: ${new TextDecoder().decode(out.stderr)}`);
}

const exists = (p: string) => {
  try {
    Deno.lstatSync(p);
    return true;
  } catch {
    return false;
  }
};

const names = (dir: string) =>
  [...Deno.readDirSync(dir)].map((e) => e.name).sort();

const read = (p: string) => exists(p) ? Deno.readTextFileSync(p) : "";

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function until(done: () => boolean) {
  for (let i = 0; i < 500 && !done(); i++) await pause(20);
  assert(done(), "timed out");
}

const sign = (app: string) =>
  sh(".", "codesign", "--force", "--sign", "-", app);

/** A Hune of `version` in `dir`: an executable, a link to it, a data file. */
async function makeApp(dir: string, version: string, helper = false) {
  const app = `${dir}/${APP}`;
  // Not "Hune/.": mkdir refuses it on Linux.
  const bin = MAC ? `${app}/${BIN}` : app;
  Deno.mkdirSync(bin, { recursive: true });
  // It answers --version; started, it writes what it was given next to the
  // profile ($2), whichever folder it runs from.
  Deno.writeTextFileSync(
    `${bin}/hune-bin`,
    `#!/bin/sh\n[ "$1" = --version ] && exit 0\necho "${version} $* HOME_FLAG=$MOZ_LEGACY_HOME PATH=$PATH" >> "$2/../started"\n`,
  );
  Deno.chmodSync(`${bin}/hune-bin`, 0o755);
  // A program of the folder that can be left running.
  if (helper) {
    Deno.copyFileSync(Deno.execPath(), `${bin}/helper`);
    if (MAC) await sign(`${bin}/helper`);
  }
  Deno.writeTextFileSync(
    MAC ? `${app}/Contents/Info.plist` : `${app}/version`,
    MAC
      ? `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>hune-bin</string>
<key>CFBundleIdentifier</key><string>app.hunebrowser.test</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>${version}</string>
</dict></plist>`
      : version,
  );
  Deno.symlinkSync("hune-bin", `${bin}/hune-link`);
  if (MAC) {
    await sign(app);
  } else {
    // The tarball's command, as linux.ts ships it, and listed with the rest.
    Deno.writeTextFileSync(
      `${app}/hune`,
      `#!/bin/sh\nexport MOZ_LEGACY_HOME=1\nexec "$(dirname -- "$(readlink -f -- "$0")")/hune-bin" "$@"\n`,
    );
    Deno.chmodSync(`${app}/hune`, 0o755);
    writeFileList(app);
  }
  return app;
}

const versionOf = (app: string) =>
  Deno.readTextFileSync(`${app}/${MAC ? "Contents/Info.plist" : "version"}`)
    .match(/\d+\.\d+\.\d+/)![0];

interface Run {
  edit?: (script: string) => string;
  app?: string;
  profile?: string;
  pid?: number;
  sha?: string;
  env?: Record<string, string>;
}

interface Fixture {
  root: string;
  app: string;
  work: string;
  previous: string;
  archive: string;
  log: () => string;
  /** The script as Hune runs it to install; `edit` breaks it on purpose. */
  install(o?: Run): Promise<boolean>;
  /** `script check`: what Hune asks before a download. */
  check(o?: Run): Promise<{ ok: boolean; why: string }>;
}

interface Options {
  change?: (next: string) => void | Promise<void>;
  extra?: string[];
  helper?: boolean;
}

/** A Hune started again in the background may still be writing. */
async function remove(dir: string) {
  for (let i = 0; i < 50; i++) {
    try {
      return Deno.removeSync(dir, { recursive: true });
    } catch {
      await pause(100);
    }
  }
  Deno.removeSync(dir, { recursive: true });
}

/** Installs 1.0.0, makes 1.1.0, lets `change` spoil it and packs it. */
async function withFixture(
  options: Options,
  then: (f: Fixture) => Promise<void>,
) {
  const root = Deno.realPathSync(
    Deno.makeTempDirSync({ prefix: "hune sh é " }),
  );
  try {
    for (const d of ["install", "next/pack", "profile", "userbin"]) {
      Deno.mkdirSync(`${root}/${d}`, { recursive: true });
    }
    const app = await makeApp(`${root}/install`, "1.0.0", options.helper);
    const next = await makeApp(`${root}/next/pack`, "1.1.0");
    await options.change?.(next);
    const archive = `${root}/profile/update.${MAC ? "zip" : "tar.xz"}`;
    const pack = `${root}/next/pack`;
    const packed = [APP, ...options.extra ?? []];
    if (options.extra) Deno.writeTextFileSync(`${root}/next/outside`, "x");
    if (!MAC) {
      await sh(pack, "tar", "-cJPf", archive, ...packed);
    } else if (options.extra) {
      // ditto takes no path above the folder.
      await sh(pack, "zip", "-qry", archive, ...packed);
    } else {
      // ditto, as the release does: links and signature attributes kept.
      await sh(pack, "ditto", "-ck", "--keepParent", APP, archive);
    }
    const sha = encodeHex(
      new Uint8Array(
        await crypto.subtle.digest("SHA-256", Deno.readFileSync(archive)),
      ),
    );
    // macOS starts the app through `open`: a stand-in that records it.
    Deno.writeTextFileSync(
      `${root}/open`,
      `#!/bin/sh\necho "open $* PATH=$PATH" >> "${root}/started"\n`,
    );
    Deno.chmodSync(`${root}/open`, 0o755);
    const script = UNIX_INSTALL_SCRIPT.replace(
      "/usr/bin/open",
      `"${root}/open"`,
    );
    const PATH = `${root}/userbin:${Deno.env.get("PATH")}`;
    let copies = 0;
    const run = (o: Run, args: string[]) => {
      const file = `${root}/profile/hune-update-${++copies}.sh`;
      Deno.writeTextFileSync(file, o.edit?.(script) ?? script);
      return new Deno.Command("/bin/sh", {
        args: [file, ...args],
        env: { PATH, ...o.env },
      }).output();
    };
    await then({
      root,
      app,
      work: `${app}.hune-update`,
      previous: `${app}.hune-update/${MAC ? "old.app" : "old"}`,
      archive,
      log: () => read(`${root}/profile/install.log`),
      async install(o = {}) {
        // The Hune that asked: by default a process that has already ended.
        let pid = o.pid;
        if (pid === undefined) {
          const gone = new Deno.Command("true").spawn();
          await gone.status;
          pid = gone.pid;
        }
        const out = await run(o, [
          String(pid),
          o.app ?? app,
          archive,
          o.sha ?? sha,
          o.profile ?? `${root}/profile`,
          `${root}/profile/install.log`,
          "1.1.0",
          OS,
        ]);
        return out.success;
      },
      async check(o = {}) {
        const out = await run(o, [
          "check",
          o.app ?? app,
          o.profile ?? `${root}/profile`,
          OS,
        ]);
        return { ok: out.success, why: new TextDecoder().decode(out.stderr) };
      },
    });
  } finally {
    await remove(root);
  }
}

/** Refused or rolled back: 1.0.0 is in place, nothing is left, it restarts. */
async function unchanged(f: Fixture, ok: boolean, why: string) {
  assert(!ok);
  assert(f.log().includes(why), f.log());
  assertEquals(versionOf(f.app), "1.0.0");
  assertEquals(names(`${f.root}/install`), [APP]);
  await until(() => exists(`${f.root}/started`));
}

/** 1.1.0 is in place, 1.0.0 is kept, Hune is started again. */
async function installed(f: Fixture) {
  assertEquals(versionOf(f.app), "1.1.0");
  assertEquals(versionOf(f.previous), "1.0.0");
  await until(() => exists(`${f.root}/started`));
}

const test = (name: string, fn: () => Promise<void>) =>
  Deno.test({ name, ignore: Deno.build.os === "windows", fn });

test("the new version replaces the old one, which is kept; links, modes, PATH", () =>
  withFixture({}, async (f) => {
    assertEquals(await f.check(), { ok: true, why: "" });
    assert(!exists(f.work), "a check writes nothing");
    assert(await f.install(), f.log());
    assert(f.log().endsWith("installed\n"), f.log());
    await installed(f);
    assertEquals(Deno.readLinkSync(`${f.app}/${BIN}/hune-link`), "hune-bin");
    assertEquals(
      Deno.statSync(`${f.app}/${BIN}/hune-bin`).mode! & 0o777,
      0o755,
    );
    assertEquals(names(`${f.root}/install`), [APP, `${APP}.hune-update`]);
    assert(!exists(f.archive));
    const started = read(`${f.root}/started`);
    assert(started.includes(`-profile ${f.root}/profile`), started);
    assert(started.includes(`PATH=${f.root}/userbin:`), started);
    // Linux: started through the `hune` command, never hune-bin alone.
    if (!MAC) assert(started.includes("HOME_FLAG=1"), started);
  }));

test("an archive with another SHA-256 is never unpacked", () =>
  withFixture({}, async (f) => {
    const ok = await f.install({ sha: "a".repeat(64) });
    await unchanged(f, ok, "does not match");
  }));

test("an entry with a path outside the folder refuses the archive", () =>
  withFixture({ extra: ["../outside"] }, async (f) => {
    await unchanged(f, await f.install(), "path outside");
  }));

for (const target of ["/etc/passwd", "../outside", "a/../../.."]) {
  test(`a link to ${target} refuses the archive`, () =>
    withFixture(
      { change: (next) => Deno.symlinkSync(target, `${next}/bad`) },
      async (f) => {
        await unchanged(f, await f.install(), "leaves its folder");
      },
    ));
}

test("a swap that fails puts the old version back", () =>
  withFixture({}, async (f) => {
    const ok = await f.install({
      edit: (s) => {
        const move = 'mv "$NEW/$TOP" "$APP"';
        assert(s.includes(move));
        return s.replace(move, "false");
      },
    });
    await unchanged(f, ok, "could not replace");
  }));

test("a profile inside the install folder, reached through a link, is refused", () =>
  withFixture({}, async (f) => {
    Deno.mkdirSync(`${f.app}/myprofile`);
    Deno.writeTextFileSync(`${f.app}/myprofile/places`, "mine");
    Deno.symlinkSync(`${f.app}/myprofile`, `${f.root}/linked-profile`);
    Deno.symlinkSync(`${f.root}/install`, `${f.root}/linked-install`);
    for (
      const [app, profile] of [
        [f.app, `${f.root}/linked-profile`],
        [`${f.root}/linked-install/${APP}`, `${f.app}/myprofile`],
      ]
    ) {
      const { ok, why } = await f.check({ app, profile });
      assert(!ok);
      assert(why.includes("profile is inside"), why);
    }
    assert(!await f.install({ profile: `${f.root}/linked-profile` }));
    assertEquals(read(`${f.app}/myprofile/places`), "mine");
    assertEquals(versionOf(f.app), "1.0.0");
  }));

test("an install folder holding the home folder is refused", () =>
  withFixture({}, async (f) => {
    Deno.mkdirSync(`${f.app}/me`);
    const { ok, why } = await f.check({ env: { HOME: `${f.app}/me` } });
    assert(!ok);
    assert(why.includes("home folder"), why);
  }));

test("files that are not Hune's in the install folder: nothing is replaced", () =>
  withFixture({}, async (f) => {
    // Unpacked flat into Downloads: the folder is Hune and the user's files.
    const places = MAC
      ? ["holiday.jpg", "Contents/Resources/holiday.jpg"]
      : ["holiday.jpg", "documents/tax.pdf", "browser-notes"];
    for (const place of places) {
      const file = `${f.app}/${place}`;
      Deno.mkdirSync(file.slice(0, file.lastIndexOf("/")), { recursive: true });
      Deno.writeTextFileSync(file, "mine");
      const { ok, why } = await f.check();
      assert(!ok, place);
      assert(why.includes("not Hune's"), why);
      assert(!await f.install(), place);
      assertEquals(read(file), "mine");
      assertEquals(versionOf(f.app), "1.0.0");
      Deno.removeSync(file);
      if (place.startsWith("documents")) Deno.removeSync(`${f.app}/documents`);
    }
  }));

Deno.test({
  name: "Linux: a folder without its list of files is never replaced",
  ignore: Deno.build.os !== "linux",
  fn: () =>
    withFixture({}, async (f) => {
      Deno.removeSync(`${f.app}/hune-files.txt`);
      assert(!(await f.check()).ok);
      await unchanged(f, await f.install(), "no list");
    }),
});

test("the user's own .old and .update folders are left alone", () =>
  withFixture({}, async (f) => {
    for (const d of [`${f.app}.old`, `${f.app}.update`]) {
      Deno.mkdirSync(d);
      Deno.writeTextFileSync(`${d}/mine`, "mine");
    }
    assert(await f.install(), f.log());
    await installed(f);
    assertEquals(read(`${f.app}.old/mine`), "mine");
    assertEquals(read(`${f.app}.update/mine`), "mine");
  }));

test("a folder of the update's name without Hune's marker is never touched", () =>
  withFixture({}, async (f) => {
    Deno.mkdirSync(`${f.work}/old`, { recursive: true });
    Deno.writeTextFileSync(`${f.work}/old/mine`, "mine");
    assert(!(await f.check()).ok);
    assert(!await f.install());
    assertEquals(read(`${f.work}/old/mine`), "mine");
    assertEquals(versionOf(f.app), "1.0.0");
  }));

test("a new version that does not start is not installed", () =>
  withFixture({
    change: async (next) => {
      Deno.writeTextFileSync(`${next}/${BIN}/hune-bin`, "#!/bin/sh\nexit 1\n");
      if (MAC) await sign(next);
    },
  }, async (f) => {
    await unchanged(f, await f.install(), "does not start");
  }));

test("killed between the two renames: the previous version comes back", () =>
  withFixture({}, async (f) => {
    const ok = await f.install({
      edit: (s) => {
        const line = s.split("\n").find((l) =>
          l.startsWith('mv "$APP" "$OLD"')
        )!;
        assert(line);
        return s.replace(line, () => `${line}\nkill -9 $$`);
      },
    });
    assert(!ok);
    await until(() => exists(`${f.root}/started`));
    assertEquals(versionOf(f.app), "1.0.0");
    assert(f.log().includes("recovered"), f.log());
  }));

test("a later run recovers a cut between the two renames", () =>
  withFixture({}, async (f) => {
    // What a script cut there leaves: its folder, its lock, no app.
    Deno.mkdirSync(`${f.work}/lock`, { recursive: true });
    Deno.writeTextFileSync(`${f.work}/.hune-update`, "");
    Deno.writeTextFileSync(`${f.work}/lock/pid`, "999999999\n");
    Deno.renameSync(f.app, f.previous);
    assert(await f.install(), f.log());
    assert(f.log().includes("recovered"), f.log());
    await installed(f);
  }));

test("it waits for the Hune that asked to quit", () =>
  withFixture({}, async (f) => {
    const hune = new Deno.Command("sleep", { args: ["3"] }).spawn();
    const done = f.install({ pid: hune.pid });
    await pause(1500);
    assertEquals(versionOf(f.app), "1.0.0");
    await hune.status;
    assert(await done, f.log());
    await installed(f);
  }));

test("it waits for any other Hune running from the folder", () =>
  withFixture({ helper: true }, async (f) => {
    const other = new Deno.Command(`${f.app}/${BIN}/helper`, {
      args: ["eval", "setTimeout(() => {}, 60000)"],
    }).spawn();
    const done = f.install();
    await pause(2500);
    assertEquals(versionOf(f.app), "1.0.0");
    other.kill("SIGKILL");
    await other.status;
    assert(await done, f.log());
    await installed(f);
  }));

test("two scripts at once: one installs, the other does nothing", () =>
  withFixture({}, async (f) => {
    const hune = new Deno.Command("sleep", { args: ["4"] }).spawn();
    const first = f.install({ pid: hune.pid });
    await until(() => exists(`${f.work}/lock/pid`));
    assert(await f.install({ pid: hune.pid }), f.log());
    assert(f.log().includes("another update is running"), f.log());
    assertEquals(versionOf(f.app), "1.0.0");
    assert(await first, f.log());
    await hune.status;
    await installed(f);
    assertEquals(read(`${f.root}/started`).trim().split("\n").length, 1);
  }));

Deno.test({
  name: "macOS: a new bundle changed after it was signed is refused",
  ignore: !MAC,
  fn: () =>
    withFixture({
      change: (next) =>
        Deno.writeTextFileSync(`${next}/${BIN}/hune-bin`, "# changed\n", {
          append: true,
        }),
    }, async (f) => {
      await unchanged(f, await f.install(), "signature");
    }),
});
