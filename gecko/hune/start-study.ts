// SPDX-License-Identifier: MPL-2.0
//
// Study for #357, never merged: several ideas for a later launch, each as a
// copy of one package whose UI alone is rebuilt with it, in one bench
// (perf-start.ts). "bound" builds take a feature out: what loading it later
// could gain at the very most, not a change to ship.
//
//   deno run -A hune/start-study.ts <Hune folder> [--only today,gate] [--rounds 20]
//       [--cases later] [--out <dir>]
//   ... --memory <folder of uBlock Origin's .xpi>   the memory of measure.ts
//       instead, with one more case: the new tab feeds nothing reads, off.

import * as path from "@std/path";
import { copy, ensureDir } from "@std/fs";
import * as esbuild from "esbuild";
import { arg } from "./qa-core.ts";
import { minifyCode } from "./minify.ts";

const ROOT = path.resolve(
  path.dirname(path.fromFileUrl(import.meta.url)),
  "..",
);
const LOADER = path.join(ROOT, "bridge", "loader-features");

type Edit = (dir: string) => void;

function run(cmd: string, args: string[], cwd: string): void {
  const r = new Deno.Command(cmd, { args, cwd }).outputSync();
  if (!r.success) {
    const d = new TextDecoder();
    throw new Error(
      `${cmd} ${args[0]}: ${d.decode(r.stdout).slice(-2000)}${
        d.decode(r.stderr).slice(-2000)
      }`,
    );
  }
}

interface Build {
  name: string;
  patches: string[];
  edits: Edit[];
  /** An edit of the unpacked omni.ja. */
  engine?: Edit;
  memory?: boolean;
}

const BUILDS: Build[] = [
  { name: "today", patches: [], edits: [], memory: true },
  { name: "today-again", patches: [], edits: [], memory: true },
  { name: "font", patches: ["font"], edits: [] },
  { name: "font+marks", patches: ["font", "marks"], edits: [] },
  { name: "lepton", patches: ["lepton"], edits: [] },
  { name: "palette", patches: ["palette"], edits: [] },
  { name: "font+lepton", patches: ["font", "lepton"], edits: [] },
  {
    name: "all",
    patches: ["font", "marks", "lepton", "palette"],
    edits: [],
    memory: true,
  },
];

function tar(args: string[], cwd: string): void {
  const root = Deno.env.get("SystemRoot") ?? "C:\\Windows";
  run(path.join(root, "System32", "tar.exe"), args, cwd);
}

async function shipped(from: string, to: string): Promise<void> {
  await ensureDir(to);
  for (const e of Deno.readDirSync(from)) {
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (e.isDirectory) await shipped(a, b);
    else if (e.name.endsWith(".js")) {
      const code = Deno.readTextFileSync(a);
      Deno.writeTextFileSync(b, await minifyCode(code) ?? code);
    } else if (!/\.map$|^jar\.mn$|^moz\.build$/.test(e.name)) {
      Deno.copyFileSync(a, b);
    }
  }
}

export async function build(
  hune: string,
  { name, patches, edits, engine }: Build,
  to: string,
): Promise<void> {
  const files = patches.map((p) =>
    path.join(ROOT, "hune", "study", `${p}.patch`)
  );
  const repo = path.dirname(ROOT);
  for (const f of files) run("git", ["apply", "-3", f], repo);
  try {
    run("deno", [
      "run",
      "-A",
      "../../tools/vite-build.ts",
      "--base",
      "chrome://noraneko/content",
    ], LOADER);
    await copy(hune, to);
    const omni = path.join(to, "omni.ja"), loose = `${to}-loose`;
    await ensureDir(loose);
    tar(["-xf", omni], loose);
    for (const e of edits) e(path.join(LOADER, "_dist"));
    const content = path.join(loose, "noraneko", "content");
    await Deno.remove(content, { recursive: true });
    await shipped(path.join(LOADER, "_dist"), content);
    for (const f of ["frame.css", "tokens.css"]) {
      Deno.copyFileSync(
        path.join(ROOT, "hune", "chrome", "theme", f),
        path.join(loose, "hune", "theme", f),
      );
    }
    engine?.(loose);
    Deno.removeSync(omni);
    const names = [...Deno.readDirSync(loose)].map((e) => e.name)
      .filter((n) => n !== "chrome.manifest").sort();
    tar([
      "--format",
      "zip",
      "--options",
      "zip:compression=store",
      "-c",
      "-f",
      omni,
      "chrome.manifest",
      ...names,
    ], loose);
    await Deno.remove(loose, { recursive: true });
  } finally {
    for (const f of [...files].reverse()) {
      run("git", ["apply", "-3", "-R", f], repo);
    }
  }
  console.log(`[study] ${name} built`);
}

if (import.meta.main) {
  const hune = path.resolve(Deno.args[0]);
  const only = arg("--only", "").split(",").filter(Boolean);
  const xpis = arg("--memory", "");
  const out = arg("--out", path.join("_dist", "start-study"));
  const builds = BUILDS.filter((b) =>
    only.length ? only.includes(b.name) : xpis ? b.memory : true
  );
  const root = Deno.makeTempDirSync({ prefix: "hune-study-" });
  for (const b of builds) await build(hune, b, path.join(root, b.name));
  await esbuild.stop();
  const args = xpis
    ? [
      "hune/measure.ts",
      "--exe",
      builds.map((b) => `${b.name}=${path.join(root, b.name, "hune.exe")}`)
        .join(),
      "--ext",
      `ublock=${xpis}`,
      "--sets",
      "ublock",
      "--starts",
      "0",
      "--counts",
      "10",
      "--headed",
    ]
    : [
      "hune/perf-start.ts",
      "--builds",
      builds.map((b) => `${b.name}=${path.join(root, b.name)}`).join(),
      "--cases",
      arg("--cases", "later"),
      "--launches",
      arg("--launches", "1"),
      "--windows",
      arg("--windows", "1"),
    ];
  const code = arg("--keep", "") ? 0 : new Deno.Command("deno", {
    args: [
      "run",
      "-A",
      ...args,
      "--rounds",
      arg("--rounds", "20"),
      "--out",
      out,
    ],
    cwd: ROOT,
    stdout: "inherit",
    stderr: "inherit",
  }).outputSync().code;
  if (!arg("--keep", "")) {
    await Deno.remove(root, { recursive: true }).catch(() => {});
  } else console.log(root);
  Deno.exit(code);
}
