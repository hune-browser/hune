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

const MAC = Deno.build.os === "darwin";
const OS = MAC ? "macos" : "linux";
const APP = MAC ? "Hune.app" : "Hune";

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

/** A Hune of `version` in `dir`: an executable, a link to it, a data file. */
async function makeApp(dir: string, version: string): Promise<string> {
  const app = `${dir}/${APP}`;
  const bin = MAC ? `${app}/Contents/MacOS` : app;
  Deno.mkdirSync(bin, { recursive: true });
  // Started again on Linux: it writes what it was given, next to the
  // profile ($2), whichever folder it was installed from.
  Deno.writeTextFileSync(
    `${bin}/hune-bin`,
    `#!/bin/sh\necho "${version} $*" >> "$2/../started"\n`,
  );
  Deno.chmodSync(`${bin}/hune-bin`, 0o755);
  Deno.symlinkSync("hune-bin", `${bin}/hune`);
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
  if (MAC) await sh(dir, "codesign", "--force", "--sign", "-", app);
  return app;
}

const versionOf = (app: string) =>
  Deno.readTextFileSync(`${app}/${MAC ? "Contents/Info.plist" : "version"}`)
    .match(/\d+\.\d+\.\d+/)![0];

interface Fixture {
  root: string;
  app: string;
  /** The folder the next version is made in, then packed. */
  next: string;
}

/**
 * Installs 1.0.0, makes 1.1.0, lets `change` spoil it, packs it and runs
 * the script; `edit` changes the script (to break the swap), `sha` what
 * Hune expects.
 */
async function update(
  options: {
    change?: (next: string) => void | Promise<void>;
    extra?: string[];
    edit?: (script: string) => string;
    sha?: string;
  },
  then: (f: Fixture, log: string, ok: boolean) => void | Promise<void>,
) {
  const root = Deno.realPathSync(
    Deno.makeTempDirSync({ prefix: "hune sh é " }),
  );
  try {
    for (const d of ["install", "next/pack", "profile"]) {
      Deno.mkdirSync(`${root}/${d}`, { recursive: true });
    }
    const app = await makeApp(`${root}/install`, "1.0.0");
    const next = await makeApp(`${root}/next/pack`, "1.1.0");
    await options.change?.(next);
    const archive = `${root}/profile/update.${MAC ? "zip" : "tar.xz"}`;
    const names = [APP, ...options.extra ?? []];
    if (options.extra) Deno.writeTextFileSync(`${root}/next/outside`, "x");
    if (MAC && !options.extra) {
      // ditto, as the release does: links and signature attributes kept.
      await sh(
        `${root}/next/pack`,
        "ditto",
        "-ck",
        "--keepParent",
        APP,
        archive,
      );
    } else if (MAC) {
      // ditto takes no path above the folder.
      await sh(`${root}/next/pack`, "zip", "-qry", archive, ...names);
    } else {
      await sh(`${root}/next/pack`, "tar", "-cJPf", archive, ...names);
    }
    const sha = options.sha ??
      encodeHex(
        new Uint8Array(
          await crypto.subtle.digest("SHA-256", Deno.readFileSync(archive)),
        ),
      );
    // macOS starts the app through `open`: a stand-in that records it.
    Deno.writeTextFileSync(
      `${root}/open`,
      `#!/bin/sh\necho "open $*" >> "${root}/started"\n`,
    );
    Deno.chmodSync(`${root}/open`, 0o755);
    let script = UNIX_INSTALL_SCRIPT.replace("/usr/bin/open", `"${root}/open"`);
    script = options.edit?.(script) ?? script;
    Deno.writeTextFileSync(`${root}/profile/hune-update.sh`, script);
    // The Hune that asked: a process that has already ended.
    const gone = new Deno.Command("true").spawn();
    await gone.status;
    const out = await new Deno.Command("/bin/sh", {
      args: [
        `${root}/profile/hune-update.sh`,
        String(gone.pid),
        app,
        archive,
        sha,
        `${root}/profile`,
        `${root}/profile/install.log`,
        "1.1.0",
        OS,
      ],
    }).output();
    // On Linux the new Hune is started in the background.
    for (let i = 0; i < 100 && !exists(`${root}/started`); i++) {
      await new Promise((r) => setTimeout(r, 20));
    }
    await then(
      { root, app, next },
      Deno.readTextFileSync(`${root}/profile/install.log`),
      out.success,
    );
  } finally {
    Deno.removeSync(root, { recursive: true });
  }
}

/** Refused or rolled back: 1.0.0 is in place, nothing is left, it restarts. */
function unchanged(f: Fixture, log: string, ok: boolean, why: string) {
  assert(!ok);
  assert(log.includes(why), log);
  assertEquals(versionOf(f.app), "1.0.0");
  assertEquals([...Deno.readDirSync(`${f.root}/install`)].map((e) => e.name), [
    APP,
  ]);
  assert(exists(`${f.root}/started`), "Hune is started again");
}

const test = (name: string, fn: () => Promise<void>) =>
  Deno.test({ name, ignore: Deno.build.os === "windows", fn });

test("the new version replaces the old one, links and modes kept", () =>
  update({}, (f, log, ok) => {
    assert(ok, log);
    assert(log.endsWith("installed\n"), log);
    assertEquals(versionOf(f.app), "1.1.0");
    const bin = MAC ? `${f.app}/Contents/MacOS` : f.app;
    assertEquals(Deno.readLinkSync(`${bin}/hune`), "hune-bin");
    assertEquals(Deno.statSync(`${bin}/hune-bin`).mode! & 0o777, 0o755);
    assertEquals(
      [...Deno.readDirSync(`${f.root}/install`)].map((e) => e.name),
      [
        APP,
      ],
    );
    assert(!exists(`${f.root}/profile/update.${MAC ? "zip" : "tar.xz"}`));
    const started = Deno.readTextFileSync(`${f.root}/started`);
    assert(started.includes(`-profile ${f.root}/profile`), started);
  }));

test("an archive with another SHA-256 is never unpacked", () =>
  update(
    { sha: "a".repeat(64) },
    (f, log, ok) => unchanged(f, log, ok, "does not match"),
  ));

test("an entry with a path outside the folder refuses the archive", () =>
  update(
    { extra: ["../outside"] },
    (f, log, ok) => unchanged(f, log, ok, "path outside"),
  ));

for (const target of ["/etc/passwd", "../outside", "a/../../.."]) {
  test(`a link to ${target} refuses the archive`, () =>
    update(
      { change: (next) => Deno.symlinkSync(target, `${next}/bad`) },
      (f, log, ok) => unchanged(f, log, ok, "leaves its folder"),
    ));
}

test("a swap that fails puts the old version back", () =>
  update(
    {
      edit: (s) => {
        const move = 'mv "$NEW/$TOP" "$APP"';
        assert(s.includes(move));
        return s.replace(move, "false");
      },
    },
    (f, log, ok) => unchanged(f, log, ok, "could not replace"),
  ));

Deno.test({
  name: "macOS: a bundle changed after it was signed is refused",
  ignore: !MAC,
  fn: () =>
    update(
      {
        change: (next) =>
          Deno.writeTextFileSync(
            `${next}/Contents/MacOS/hune-bin`,
            "#!/bin/sh\n",
            {
              append: true,
            },
          ),
      },
      (f, log, ok) => unchanged(f, log, ok, "signature"),
    ),
});
