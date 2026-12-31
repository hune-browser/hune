// SPDX-License-Identifier: MPL-2.0
//
// The Linux base and the Flatpak sources (hune/linux.ts, hune/linux/): the
// files a desktop reads hold together before any build runs.
//
//   deno test -A hune/linux_test.ts

import { assert, assertEquals, assertThrows } from "@std/assert";
import { parse } from "@std/yaml";
import * as path from "@std/path";
import {
  addCommand,
  addInstaller,
  APP_ID,
  FLATPAK_FILES,
  folderFaults,
  ICON_SIZES,
  renderManifest,
  renderMetainfo,
  tarballName,
  writeFlatpakSources,
} from "./linux.ts";

const DIR = new URL("./linux/", import.meta.url);
const read = (name: string) =>
  Deno.readTextFileSync(new URL(name, DIR)).replaceAll("\r\n", "\n");
const SHA = "a".repeat(64);

/** A desktop entry as groups of keys. */
function desktop(text: string): Map<string, Map<string, string>> {
  const groups = new Map<string, Map<string, string>>();
  let current: Map<string, string> | undefined;
  for (const line of text.split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const group = /^\[(.+)\]$/.exec(line);
    if (group) {
      current = new Map();
      groups.set(group[1], current);
      continue;
    }
    const at = line.indexOf("=");
    assert(at > 0 && current, `desktop entry: bad line ${line}`);
    current.set(line.slice(0, at), line.slice(at + 1));
  }
  return groups;
}

Deno.test("linux: the desktop entry names Hune's command, icon and windows", () => {
  const groups = desktop(read(`${APP_ID}.desktop`));
  const main = groups.get("Desktop Entry")!;
  assertEquals(main.get("Type"), "Application");
  assertEquals(main.get("Name"), "Hune");
  assertEquals(main.get("Exec"), "hune %u");
  // The icon and the windows carry the application id: the launcher gives
  // the same one to --name and --class.
  assertEquals(main.get("Icon"), APP_ID);
  assertEquals(main.get("StartupWMClass"), APP_ID);
  const launcher = read("hune.sh");
  assert(launcher.startsWith("#!/bin/sh\n"));
  assert(
    launcher.includes(
      `exec /app/lib/hune/hune-bin --name ${APP_ID} --class ${APP_ID} "$@"`,
    ),
  );
  // Offered as a web browser: the schemes "default browser" asks for.
  const mime = main.get("MimeType")!.split(";").filter(Boolean);
  for (
    const m of ["text/html", "x-scheme-handler/http", "x-scheme-handler/https"]
  ) {
    assert(mime.includes(m), m);
  }
  assert(mime.includes("application/pdf"), "PDF files open with Hune");
  assert(main.get("Categories")!.split(";").includes("WebBrowser"));
  // Every action has its group, with a name and a command.
  for (const id of main.get("Actions")!.split(";").filter(Boolean)) {
    const action = groups.get(`Desktop Action ${id}`);
    assert(action, `no group for the action ${id}`);
    assert(action.get("Name"));
    assert(action.get("Exec")!.startsWith("hune --"));
  }
  assertEquals(groups.size, 3);
});

Deno.test("linux: no file a desktop shows names another browser", () => {
  for (const name of [`${APP_ID}.desktop`, `${APP_ID}.metainfo.xml`]) {
    assertEquals(read(name).match(/firefox|floorp|mozilla/i), null, name);
  }
});

Deno.test("linux: the AppStream data gets the version and the date", () => {
  const template = read(`${APP_ID}.metainfo.xml`);
  assert(template.includes(`<id>${APP_ID}</id>`));
  assert(
    template.includes(
      `<launchable type="desktop-id">${APP_ID}.desktop</launchable>`,
    ),
  );
  const text = renderMetainfo(template, "1.0.1", "2026-12-14");
  assert(text.includes('<release version="1.0.1" date="2026-12-14"/>'));
  assert(!text.includes("@"));
  // Each opening tag has its closing one (the file is hand-written).
  const names = (re: RegExp) => [...text.matchAll(re)].map((m) => m[1]).sort();
  assertEquals(
    names(/<([a-z_]+)(?:\s[^<>]*[^/<>])?>/g),
    names(/<\/([a-z_]+)>/g),
  );
  assertThrows(() => renderMetainfo(template, "1.0", "2026-12-14"));
  assertThrows(() => renderMetainfo(template, "1.0.1", "14/12/2026"));
  assertThrows(() => renderMetainfo(text, "1.0.1", "2026-12-14"));
});

Deno.test("linux: the manifest installs what it names, in a closed sandbox", () => {
  const template = read(`${APP_ID}.yml`);
  // The template is YAML too.
  assertEquals(parse(template) !== null, true);
  const doc = parse(
    renderManifest(template, { file: "../Hune.tar.xz", sha256: SHA }),
    // deno-lint-ignore no-explicit-any
  ) as any;
  assertEquals(doc["app-id"], APP_ID);
  assertEquals(doc.command, "hune");
  assertEquals(doc["runtime-version"], doc["base-version"]);
  assertEquals(doc.base, "org.mozilla.firefox.BaseApp");

  const args: string[] = doc["finish-args"];
  // The profile of the portable package, kept in the application's folder.
  assert(args.includes("--persist=.hune"));
  assert(args.includes("--socket=wayland"));
  assert(args.includes("--socket=fallback-x11"));
  assert(!args.includes("--socket=x11"), "x11 only as a fallback");
  // Never the home folder, the host or the session bus as a whole.
  for (const a of args) {
    assert(
      !/^--filesystem=(home|host|host-os|host-etc)\b/.test(a) &&
        !/^--socket=(session|system)-bus$/.test(a) && a !== "--allow=devel",
      a,
    );
  }
  assert(args.includes("--own-name=org.mozilla.hune.*"));

  assertEquals(doc.modules.length, 1);
  const module = doc.modules[0];
  assertEquals(module["build-options"], { strip: false, "no-debuginfo": true });
  const commands: string = module["build-commands"].join("\n");
  assert(commands.includes("cp -a Hune ${FLATPAK_DEST}/lib/hune"));
  assert(commands.includes("hune.sh ${FLATPAK_DEST}/bin/hune"));
  assert(commands.includes(`for s in ${ICON_SIZES.join(" ")};`));

  const [archive, ...rest] = module.sources;
  assertEquals(archive.type, "archive");
  assertEquals(archive.path, "../Hune.tar.xz");
  assertEquals(archive.sha256, SHA);
  assertEquals(archive["strip-components"], 0);
  // Every other source is a file linux.ts writes next to the manifest.
  const files = rest.filter((s: { type: string }) => s.type === "file")
    .map((s: { path: string }) => s.path).sort();
  assertEquals(files, [...FLATPAK_FILES, `${APP_ID}.metainfo.xml`].sort());
  for (const f of files) {
    assert(commands.includes(f.replace(APP_ID, "${FLATPAK_ID}")), f);
  }
  assertEquals(rest.filter((s: { type: string }) => s.type === "dir"), [
    { type: "dir", path: "icons", dest: "icons" },
  ]);
});

Deno.test("linux: the manifest of a release downloads the tarball", () => {
  const template = read(`${APP_ID}.yml`);
  const url = `https://example.org/v1.0.1/${tarballName("1.0.1")}`;
  // deno-lint-ignore no-explicit-any
  const doc = parse(renderManifest(template, { url, sha256: SHA })) as any;
  const archive = doc.modules[0].sources[0];
  assertEquals(archive.url, url);
  assertEquals(archive.path, undefined);
  assertThrows(() => renderManifest(template, { sha256: SHA }));
  assertThrows(() => renderManifest(template, { url, file: "x", sha256: SHA }));
  assertThrows(() => renderManifest(template, { url, sha256: "abc" }));
  assertThrows(() =>
    renderManifest(template, { url: "http://example.org/x.zip", sha256: SHA })
  );
});

Deno.test("linux: the Flatpak sources are complete next to the manifest", () => {
  const dir = Deno.makeTempDirSync({ prefix: "linux-test-" });
  try {
    const out = path.join(dir, "flatpak");
    const manifest = writeFlatpakSources(out, {
      version: "1.0.1",
      date: "2026-12-14",
      sha256: SHA,
      tarball: tarballName("1.0.1"),
    });
    // deno-lint-ignore no-explicit-any
    const doc = parse(Deno.readTextFileSync(manifest)) as any;
    for (const s of doc.modules[0].sources) {
      if (s.type === "archive") {
        assertEquals(s.path, "../Hune-1.0.1-linux-x86_64.tar.xz");
        continue;
      }
      assert(Deno.statSync(path.join(out, s.path)), s.path);
    }
    for (const size of ICON_SIZES) {
      assert(Deno.statSync(path.join(out, "icons", `icon${size}.png`)).size);
    }
    assert(Deno.statSync(path.join(out, "icons", "icon.svg")).size);
    assert(
      Deno.readTextFileSync(path.join(out, `${APP_ID}.metainfo.xml`))
        .includes('version="1.0.1"'),
    );
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test({
  name: "linux: a folder is checked before it becomes the tarball",
  // Executable bits and links: not on a Windows file system.
  ignore: Deno.build.os === "windows",
  fn() {
    const dir = Deno.makeTempDirSync({ prefix: "linux-test-" });
    try {
      assertEquals(folderFaults(dir), [
        "hune-bin is missing",
        "omni.ja is missing",
        "browser/omni.ja is missing",
        "libxul.so is missing",
        "browser/chrome/icons/default: window icons not loose",
      ]);
      const icons = path.join(dir, "browser/chrome/icons/default");
      Deno.mkdirSync(icons, { recursive: true });
      for (
        const f of [
          "omni.ja",
          "browser/omni.ja",
          "libxul.so",
          "browser/chrome/icons/default/default128.png",
        ]
      ) Deno.writeTextFileSync(path.join(dir, f), "x");
      Deno.writeTextFileSync(path.join(dir, "hune-bin"), "x", { mode: 0o644 });
      assertEquals(folderFaults(dir), ["hune-bin is not executable"]);
      Deno.chmodSync(path.join(dir, "hune-bin"), 0o755);
      assertEquals(folderFaults(dir), []);
      // Loose resources (package.ts --no-omni) take the command's name.
      Deno.mkdirSync(path.join(dir, "hune"));
      assertEquals(folderFaults(dir), [
        "hune is a folder: package without --no-omni",
      ]);
      Deno.removeSync(path.join(dir, "hune"));
      addCommand(dir);
      addCommand(dir);
      assert((Deno.statSync(path.join(dir, "hune")).mode! & 0o111) === 0o111);
      assertEquals(folderFaults(dir), []);
    } finally {
      Deno.removeSync(dir, { recursive: true });
    }
  },
});

/** A packed folder as the tarball holds it, and an empty home. */
function unpacked(folder = "my apps") {
  const root = Deno.makeTempDirSync({ prefix: "linux-test-" });
  // A space in the path, as a home folder may have.
  const dir = path.join(root, folder, "Hune");
  const home = path.join(root, "home");
  const icons = path.join(dir, "browser/chrome/icons/default");
  Deno.mkdirSync(icons, { recursive: true });
  Deno.mkdirSync(path.join(home, ".hune"), { recursive: true });
  Deno.writeTextFileSync(path.join(home, ".hune", "profiles.ini"), "x");
  Deno.writeTextFileSync(path.join(icons, "default128.png"), "icon");
  Deno.writeTextFileSync(path.join(dir, "hune-bin"), "x", { mode: 0o755 });
  addCommand(dir);
  addInstaller(dir);
  const run = (script: string) => {
    const out = new Deno.Command(path.join(dir, script), {
      clearEnv: true,
      env: { HOME: home, PATH: Deno.env.get("PATH") ?? "" },
    }).outputSync();
    assert(out.success, new TextDecoder().decode(out.stderr));
    return new TextDecoder().decode(out.stdout);
  };
  const at = (rel: string) => path.join(home, rel);
  const there = (rel: string) => {
    try {
      Deno.lstatSync(at(rel));
      return true;
    } catch {
      return false;
    }
  };
  return { root, dir, run, at, there };
}

const ENTRY = `.local/share/applications/${APP_ID}.desktop`;
const ICON = `.local/share/icons/hicolor/128x128/apps/${APP_ID}.png`;
const COMMAND = ".local/bin/hune";

Deno.test({
  name:
    "linux: install.sh adds the entry, icon and command; uninstall.sh undoes",
  ignore: Deno.build.os === "windows",
  fn() {
    const { root, dir, run, at, there } = unpacked();
    try {
      const before = [...Deno.readDirSync(dir)].map((e) => e.name).sort();
      run("install.sh");
      // Twice: its own files are made again, not left as foreign ones.
      assertEquals(run("install.sh").includes("kept:"), false);
      const entry = Deno.readTextFileSync(at(ENTRY));
      const exec = `Exec="${Deno.realPathSync(dir)}/hune" `;
      assertEquals(entry.split(exec).length, 4, entry);
      assert(entry.includes("application/pdf"));
      assertEquals(Deno.readTextFileSync(at(ICON)), "icon");
      assertEquals(
        Deno.realPathSync(at(COMMAND)),
        Deno.realPathSync(path.join(dir, "hune")),
      );
      // Nothing is added to Hune's folder.
      assertEquals(
        [...Deno.readDirSync(dir)].map((e) => e.name).sort(),
        before,
      );
      run("uninstall.sh");
      for (const rel of [ENTRY, ICON, COMMAND]) {
        assertEquals(there(rel), false, rel);
      }
      assert(there(".hune/profiles.ini"), "the profile stays");
      assert(Deno.statSync(path.join(dir, "hune-bin")));
      run("uninstall.sh");
    } finally {
      Deno.removeSync(root, { recursive: true });
    }
  },
});

Deno.test({
  name: "linux: install.sh and uninstall.sh leave files they did not make",
  ignore: Deno.build.os === "windows",
  fn() {
    const { root, run, at, there } = unpacked();
    try {
      Deno.mkdirSync(at(".local/bin"), { recursive: true });
      Deno.writeTextFileSync(at(COMMAND), "someone else's hune");
      assert(run("install.sh").includes("kept:"));
      assertEquals(Deno.readTextFileSync(at(COMMAND)), "someone else's hune");
      // Changed after the install: kept by the removal.
      Deno.writeTextFileSync(at(ENTRY), "mine now");
      run("uninstall.sh");
      assertEquals(Deno.readTextFileSync(at(ENTRY)), "mine now");
      assertEquals(Deno.readTextFileSync(at(COMMAND)), "someone else's hune");
      assertEquals(there(ICON), false);
    } finally {
      Deno.removeSync(root, { recursive: true });
    }
  },
});

Deno.test({
  name: "#155 linux: the hune command starts hune-bin with no ~/Hune to make",
  ignore: Deno.build.os === "windows",
  fn() {
    const { root, dir } = unpacked();
    try {
      Deno.writeTextFileSync(
        path.join(dir, "hune-bin"),
        '#!/bin/sh\necho "$MOZ_LEGACY_HOME|$MOZ_APP_LAUNCHER|$*"\n',
      );
      // Through a link, as ~/.local/bin/hune is.
      const link = path.join(root, "hune");
      Deno.symlinkSync(path.join(dir, "hune"), link);
      const out = new Deno.Command(link, {
        args: ["a b"],
        clearEnv: true,
        env: { PATH: Deno.env.get("PATH") ?? "" },
      }).outputSync();
      assertEquals(
        new TextDecoder().decode(out.stdout).trim(),
        `1|${
          Deno.realPathSync(dir)
        }/hune|--name ${APP_ID} --class ${APP_ID} a b`,
      );
    } finally {
      Deno.removeSync(root, { recursive: true });
    }
  },
});

Deno.test({
  name: "#155 linux: an install cut short is finished by a rerun, then removed",
  ignore: Deno.build.os === "windows",
  fn() {
    const { root, run, at, there } = unpacked();
    try {
      // A file where the icons' folder goes: the script stops after the entry.
      Deno.mkdirSync(at(".local/share"), { recursive: true });
      Deno.writeTextFileSync(at(".local/share/icons"), "in the way");
      assertThrows(() => run("install.sh"));
      assert(there(ENTRY), "cut after the first file");
      assertEquals(there(COMMAND), false);
      Deno.removeSync(at(".local/share/icons"));
      assertEquals(run("install.sh").includes("kept:"), false);
      run("uninstall.sh");
      for (const rel of [ENTRY, ICON, COMMAND]) {
        assertEquals(there(rel), false, rel);
      }
    } finally {
      Deno.removeSync(root, { recursive: true });
    }
  },
});

Deno.test({
  name: "#155 linux: the entry's command is quoted only when it must be",
  // GIO reads a quoted command as a program named with its quotes.
  ignore: Deno.build.os === "windows",
  fn() {
    const { root, dir, run, at } = unpacked("apps");
    try {
      run("install.sh");
      assert(
        Deno.readTextFileSync(at(ENTRY)).includes(
          `\nExec=${Deno.realPathSync(dir)}/hune %u\n`,
        ),
      );
    } finally {
      Deno.removeSync(root, { recursive: true });
    }
  },
});
