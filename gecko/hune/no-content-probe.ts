// SPDX-License-Identifier: MPL-2.0
//
// How often a start has no content process, so that no page loads (issue
// #398), and why. CI only (it closes and kills browsers), Windows only.
//
//   deno run -A hune/no-content-probe.ts --exe a=<a.exe>,b=<b.exe>
//       --minutes 45 --out <folder>
//
// Every start opens a page of a local server that calls it back from its own
// script: the call proves a content process ran. No call in 20 s is a stuck
// session. The ways to start:
//   null    as the QA and measure.ts do: Marionette, the null device as
//           standard handles
//   pipe    the same with pipes
//   update  as Hune's update script does: `start` in a hidden cmd.exe
//   shell   ShellExecute, as another program opening the browser
//   link    a shortcut opened by explorer.exe, as a person does
//   terminal, powershell, startprocess   typed in a console
//   restart  Hune's own "Restart", from a session started as "shell"
//   script   the update script's way in full: a hidden cmd.exe started by the
//            browser itself (nsIProcess), which waits, then `start`
//
// Suspect: the browser's standard output and error are numbers its launcher
// gave without the handles behind them. When such a number names one of the
// browser's own files or pipes, the sandbox passes it to every child and
// Windows refuses to create the process. So each start also reads those
// numbers in the browser and what they name there.

import * as path from "@std/path";
import { isolatedEnv, launchHune } from "./qa-sandbox.ts";
import { NEUTRAL_PREFS } from "./bench-browsers-core.ts";
import { MarionetteClient } from "../tools/src/browser_connector.ts";

const STUCK_MS = 20_000;
const WATCH_MS = 60_000;
const PORT = 2950;
const UI = [
  "shell",
  "link",
  "terminal",
  "powershell",
  "startprocess",
  "restart",
  "script",
];
const WAYS = ["null", "update", "null", "pipe", "null", "update", "null", "ui"];

function arg(name: string, fallback: string): string {
  const i = Deno.args.indexOf(name);
  return i >= 0 ? Deno.args[i + 1] : fallback;
}

const out = path.resolve(arg("--out", path.join("_dist", "no-content")));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const within = <T>(p: Promise<T>, ms: number): Promise<T | "timeout"> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"timeout">((r) => {
    timer = setTimeout(() => r("timeout"), ms);
  });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
};

async function taskkill(...args: string[]): Promise<void> {
  await new Deno.Command("taskkill", { args, stdout: "null", stderr: "null" })
    .output();
}

if (!Deno.env.get("GITHUB_ACTIONS")) {
  throw new Error("CI only: it closes and kills every browser it is given");
}
// ShellExecute gives this process's environment to what it starts: the
// sandbox of launchHune, for the browsers it does not start itself.
for (const [k, v] of Object.entries(isolatedEnv())) Deno.env.set(k, v);
Deno.env.set("MOZ_REMOTE_ALLOW_SYSTEM_ACCESS", "1");

// -------------------------------------------------------------- processes

const k32 = Deno.dlopen("kernel32.dll", {
  CreateToolhelp32Snapshot: { parameters: ["u32", "u32"], result: "usize" },
  Process32FirstW: { parameters: ["usize", "buffer"], result: "i32" },
  Process32NextW: { parameters: ["usize", "buffer"], result: "i32" },
  OpenProcess: { parameters: ["u32", "i32", "u32"], result: "usize" },
  CloseHandle: { parameters: ["usize"], result: "i32" },
  ReadProcessMemory: {
    parameters: ["usize", "u64", "buffer", "usize", "buffer"],
    result: "i32",
  },
  DuplicateHandle: {
    parameters: ["usize", "u64", "usize", "buffer", "u32", "i32", "u32"],
    result: "i32",
  },
  GetHandleInformation: { parameters: ["usize", "buffer"], result: "i32" },
  GetFileType: { parameters: ["usize"], result: "u32", nonblocking: true },
}).symbols;
const nt = Deno.dlopen("ntdll.dll", {
  NtQueryInformationProcess: {
    parameters: ["usize", "u32", "buffer", "u32", "buffer"],
    result: "i32",
  },
  NtQueryObject: {
    parameters: ["usize", "u32", "buffer", "u32", "buffer"],
    result: "i32",
  },
}).symbols;
const shell = Deno.dlopen("shell32.dll", {
  ShellExecuteW: {
    parameters: ["usize", "buffer", "buffer", "buffer", "buffer", "i32"],
    result: "usize",
  },
}).symbols;

const THIS_PROCESS = 0xffff_ffff_ffff_ffffn;

function wide(text: string): Uint8Array<ArrayBuffer> {
  const units = new Uint16Array(text.length + 1);
  for (let i = 0; i < text.length; i++) units[i] = text.charCodeAt(i);
  return new Uint8Array(units.buffer);
}

/** What ShellExecute does with a file; `show` 0 hides its window. */
function shellExecute(file: string, args: string, show: number): void {
  const r = shell.ShellExecuteW(
    0n,
    wide("open"),
    wide(file),
    wide(args),
    wide(path.dirname(file)),
    show,
  );
  if (r <= 32n) throw new Error(`ShellExecute ${file}: ${r}`);
}

function read(process: bigint, at: bigint, size: number): DataView | null {
  const b = new Uint8Array(size);
  const ok = k32.ReadProcessMemory(
    process,
    at,
    b,
    BigInt(size),
    new Uint8Array(8),
  );
  return ok ? new DataView(b.buffer) : null;
}

/** Address of the process's RTL_USER_PROCESS_PARAMETERS. */
function parameters(process: bigint): bigint | null {
  const basic = new Uint8Array(48);
  if (nt.NtQueryInformationProcess(process, 0, basic, 48, new Uint8Array(4))) {
    return null;
  }
  const peb = new DataView(basic.buffer).getBigUint64(8, true);
  return read(process, peb + 0x20n, 8)?.getBigUint64(0, true) ?? null;
}

function withProcess<T>(pid: number, use: (h: bigint) => T): T | null {
  // Query, read memory, duplicate handles.
  const h = k32.OpenProcess(0x0400 | 0x0010 | 0x0040, 0, pid);
  if (!h) return null;
  try {
    return use(h);
  } finally {
    k32.CloseHandle(h);
  }
}

function commandLine(pid: number): string | null {
  return withProcess(pid, (h) => {
    const p = parameters(h);
    const s = p && read(h, p + 0x70n, 16);
    if (!s) return null;
    const size = s.getUint16(0, true);
    const text = size ? read(h, s.getBigUint64(8, true), size) : null;
    return text && new TextDecoder("utf-16le").decode(text.buffer);
  });
}

interface Std {
  /** The number GetStdHandle gives in the browser. */
  value: number;
  /** What it names there: "File", "Event"..., "" when nothing. */
  object: string;
  /** 1 disk, 2 character device, 3 pipe (files only). */
  fileType?: number;
  inherit?: boolean;
  /** A file or a pipe that cannot be inherited: what Windows refuses. */
  bad: boolean;
}

async function standardHandle(
  pid: number,
  offset: bigint,
): Promise<Std | null> {
  const found = withProcess(pid, (h) => {
    const p = parameters(h);
    const value = p && read(h, p + offset, 8)?.getBigUint64(0, true);
    if (value === null || value === undefined) return null;
    const copy = new BigUint64Array(1);
    const copied = new Uint8Array(copy.buffer);
    // 2 same access, 4 same attributes (keeps the inherit flag).
    const ok = value !== 0n &&
      k32.DuplicateHandle(h, value, THIS_PROCESS, copied, 0, 0, 6);
    return { value: Number(value), copy: ok ? copy[0] : 0n };
  });
  if (!found) return null;
  const { value, copy } = found;
  if (!copy) return { value, object: "", bad: false };
  const info = new Uint8Array(1024);
  nt.NtQueryObject(copy, 2, info, 1024, new Uint8Array(4));
  const size = new DataView(info.buffer).getUint16(0, true);
  const object = new TextDecoder("utf-16le").decode(
    info.subarray(104, 104 + size),
  );
  const flags = new Uint8Array(4);
  k32.GetHandleInformation(copy, flags);
  const inherit = (flags[0] & 1) === 1;
  let fileType: number | undefined;
  if (object === "File") {
    // A pipe being read elsewhere can hold this call.
    const t = await within(k32.GetFileType(copy), 2000);
    fileType = t === "timeout" ? 3 : t;
  }
  k32.CloseHandle(copy);
  return {
    value,
    object,
    fileType,
    inherit,
    bad: (fileType === 1 || fileType === 3) && !inherit,
  };
}

interface Proc {
  pid: number;
  parent: number;
}

/** Every process called `name`, read in a few milliseconds. */
function processesNamed(name: string): Proc[] {
  const snapshot = k32.CreateToolhelp32Snapshot(2, 0);
  const entry = new Uint8Array(568);
  const view = new DataView(entry.buffer);
  view.setUint32(0, 568, true);
  const found: Proc[] = [];
  let more = k32.Process32FirstW(snapshot, entry);
  while (more) {
    let exe = "";
    for (let i = 44; i < 564; i += 2) {
      const c = view.getUint16(i, true);
      if (!c) break;
      exe += String.fromCharCode(c);
    }
    if (exe.toLowerCase() === name) {
      found.push({
        pid: view.getUint32(8, true),
        parent: view.getUint32(32, true),
      });
    }
    more = k32.Process32NextW(snapshot, entry);
  }
  k32.CloseHandle(snapshot);
  return found;
}

/** The browser process (the launcher's child when it has one) and Gecko's children. */
function family(name: string): { browser: number | null; children: number } {
  const all = processesNamed(name).map((p) => ({
    ...p,
    child: commandLine(p.pid)?.includes("-contentproc") ?? false,
  }));
  const tops = all.filter((p) => !p.child);
  const browser = tops.find((p) => tops.some((q) => q.pid === p.parent)) ??
    (tops.length === 1 ? tops[0] : undefined);
  return {
    browser: browser?.pid ?? null,
    children: all.filter((p) => p.child).length,
  };
}

// ------------------------------------------------------------------ page

const alive = new Map<string, number>();

const http = Deno.serve(
  { hostname: "127.0.0.1", port: 0, onListen: () => {} },
  (req) => {
    const url = new URL(req.url);
    const id = url.searchParams.get("id") ?? "";
    if (url.pathname === "/alive") {
      if (!alive.has(id)) alive.set(id, performance.now());
      return new Response("ok");
    }
    return new Response(
      `<!doctype html><title>probe</title><p>${Number(id) || 0}</p>` +
        "<script>fetch('/alive' + location.search)</script>",
      {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
        },
      },
    );
  },
);
const origin = `http://127.0.0.1:${(http.addr as Deno.NetAddr).port}`;

// ----------------------------------------------------------------- start

interface Result {
  arm: string;
  way: string;
  /** With Gecko's log of its process launches. */
  logged: boolean;
  n: number;
  at: string;
  /** Start to the page's call, ms; null when it never came. */
  aliveMs: number | null;
  stuck: boolean;
  /** Gecko's child processes after 20 s, and at the end of the watch. */
  children: number[];
  /** The browser's standard output and error as the session settled. */
  stdout: Std | null;
  stderr: Std | null;
  /** One of them was a file or pipe that cannot be inherited, at any time. */
  badSeen: boolean;
  /** Stuck, a second page asked for by hand: did it load. */
  second?: boolean;
  closeMs: number;
  forced: boolean;
}

function newProfile(): string {
  const dir = Deno.makeTempDirSync({ prefix: "hune-probe-" });
  const prefs = {
    ...NEUTRAL_PREFS,
    "browser.startup.page": 1,
    "browser.preonboarding.enabled": false,
    "termsofuse.bypassNotification": true,
    "datareporting.policy.dataSubmissionPolicyBypassNotification": true,
    "hune.onboarding.done": true,
    "hune.onboarding.shown": true,
    "marionette.port": PORT,
    "remote.prefs.recommended": false,
  };
  Deno.writeTextFileSync(
    path.join(dir, "user.js"),
    Object.entries(prefs)
      .map(([k, v]) => `user_pref("${k}", ${JSON.stringify(v)});\n`).join(""),
  );
  return dir;
}

const STATE = `
  return ChromeUtils.requestProcInfo().then((i) => ({
    remote: Services.appinfo.browserTabsRemoteAutostart,
    children: i.children.map((c) => c.type),
    tabs: [...gBrowser.tabs].map((t) => ({
      url: t.linkedBrowser.currentURI?.spec,
      busy: t.hasAttribute("busy"),
      hasRemoteTab: !!t.linkedBrowser.frameLoader?.remoteTab,
    })),
    console: Services.console.getMessageArray().slice(-60)
      .map((m) => String(m.message ?? m).slice(0, 300)),
  }));`;

function launch(
  way: string,
  exe: string,
  profile: string,
  url: string,
  log: Record<string, string>,
): void {
  if (way === "null" || way === "pipe") {
    const { child } = launchHune(exe, {
      args: ["--marionette", "--no-remote", "-profile", profile, url],
      env: {
        MOZ_CRASHREPORTER_DISABLE: "1",
        MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1",
        ...log,
      },
      sandbox: isolatedEnv(),
      ...(way === "pipe" ? { stdout: "piped", stderr: "piped" } : {}),
    });
    if (way === "pipe") {
      child.stdout.pipeTo(new WritableStream()).catch(() => {});
      child.stderr.pipeTo(new WritableStream()).catch(() => {});
    }
    child.status.catch(() => {});
    return;
  }
  // These get this process's environment (a shortcut: explorer.exe's).
  for (const k of ["MOZ_LOG", "MOZ_LOG_FILE"]) Deno.env.delete(k);
  for (const [k, v] of Object.entries(log)) Deno.env.set(k, v);
  const args = `-profile "${profile}" "${url}"`;
  if (way === "shell") return shellExecute(exe, args, 1);
  if (way === "restart" || way === "script") {
    return shellExecute(exe, `--marionette ${args}`, 1);
  }
  const line = {
    update: `start "" "${exe}" ${args}`,
    terminal: `"${exe}" ${args}`,
    powershell:
      `powershell -NoProfile -Command "& '${exe}' -profile '${profile}' '${url}'"`,
    startprocess:
      `powershell -NoProfile -Command "Start-Process '${exe}' -ArgumentList '-profile','${profile}','${url}'"`,
  }[way];
  const file = path.join(out, "work", line ? "u.cmd" : "l.lnk");
  if (line) {
    Deno.writeTextFileSync(file, `@echo off\r\n${line}\r\n`);
    return shellExecute(file, "", 0);
  }
  const link =
    `$s = (New-Object -ComObject WScript.Shell).CreateShortcut('${file}'); ` +
    `$s.TargetPath = '${exe}'; $s.Arguments = '${args}'; $s.Save()`;
  new Deno.Command("powershell", { args: ["-NoProfile", "-Command", link] })
    .outputSync();
  shellExecute(
    path.join(Deno.env.get("SystemRoot") ?? "C:\\Windows", "explorer.exe"),
    `"${file}"`,
    1,
  );
}

async function one(
  arm: string,
  exe: string,
  way: string,
  profile: string,
  n: number,
  logged: boolean,
): Promise<Result> {
  const name = path.basename(exe).toLowerCase();
  const id = String(n);
  const tag = `${arm}-${way}-${n}`;
  const marionette = way === "null" || way === "pipe";
  const r: Result = {
    arm,
    way,
    logged,
    n,
    at: new Date().toISOString(),
    aliveMs: null,
    stuck: false,
    children: [],
    stdout: null,
    stderr: null,
    badSeen: false,
    closeMs: 0,
    forced: false,
  };
  let t0 = performance.now();
  launch(
    way,
    exe,
    profile,
    `${origin}/?id=${id}`,
    logged
      ? {
        MOZ_LOG:
          "timestamp,sync,ChildProcessLifecycle:5,Process:4,SandboxBroker:5,chromium:3",
        MOZ_LOG_FILE: path.join(out, "logs", tag),
      }
      : {},
  );
  let before: number | null = null;
  const look = async () => {
    const { browser } = family(name);
    if (browser === null || browser === before) return;
    r.stdout = await standardHandle(browser, 0x28n) ?? r.stdout;
    r.stderr = await standardHandle(browser, 0x30n) ?? r.stderr;
    r.badSeen ||= !!(r.stdout?.bad || r.stderr?.bad);
  };
  const watch = async (until: number) => {
    while (performance.now() - t0 < until && !alive.has(id)) {
      await look();
      await sleep(100);
    }
  };
  let m: MarionetteClient | null = null;
  const ask = async (script: string, args: unknown[] = []) => {
    try {
      if (!m) {
        const c = await within(MarionetteClient.connect(PORT), 60_000);
        if (c === "timeout") return "no Marionette in 60 s";
        m = c;
        await within(m.setContext("chrome"), 10_000);
      }
      return await within(m.executeScript(script, args), 20_000);
    } catch (e) {
      return `error: ${e instanceof Error ? e.message : e}`;
    }
  };
  await watch(STUCK_MS);
  if ((way === "restart" || way === "script") && alive.has(id)) {
    before = family(name).browser;
    r.stdout = r.stderr = null;
    await sleep(1500);
    alive.delete(id);
    const file = path.join(out, "work", "s.cmd");
    Deno.writeTextFileSync(
      file,
      "@echo off\r\n%SystemRoot%\\System32\\PING.EXE -n 6 127.0.0.1 >nul\r\n" +
        `start "" "${exe}" -profile "${profile}" "${origin}/?id=${id}"\r\n`,
    );
    const said = await ask(
      way === "restart"
        ? "Services.tm.dispatchToMainThread(() => Services.startup.quit(" +
          "Services.startup.eAttemptQuit | Services.startup.eRestart)); return 'ok';"
        : `const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
          file.initWithPath(arguments[0]);
          const p = Cc["@mozilla.org/process/util;1"].createInstance(Ci.nsIProcess);
          p.init(file);
          p.startHidden = true;
          p.noShell = true;
          p.runw(false, [], 0);
          Services.tm.dispatchToMainThread(() =>
            Services.startup.quit(Services.startup.eAttemptQuit));
          return "ok";`,
      [file],
    );
    if (said !== "ok") console.log(`[probe] ${tag}: ${JSON.stringify(said)}`);
    m = null;
    t0 = performance.now();
    await watch(STUCK_MS + 10_000);
  }
  await look();
  if (!alive.has(id)) {
    r.stuck = true;
    r.children.push(family(name).children);
    console.log(
      `[probe] STUCK ${tag} children=${r.children} stdout=${
        JSON.stringify(r.stdout)
      } stderr=${JSON.stringify(r.stderr)}`,
    );
    const details: Record<string, unknown> = {};
    if (marionette) details.state = await ask(STATE);
    await watch(WATCH_MS);
    if (marionette && !alive.has(id)) {
      const again = `${id}00000`;
      await ask(
        "gBrowser.selectedTab = gBrowser.addTrustedTab(arguments[0], {});",
        [`${origin}/?id=${again}`],
      );
      await sleep(10_000);
      r.second = alive.has(again);
      details.after = await ask(STATE);
    }
    r.children.push(family(name).children);
    Deno.writeTextFileSync(
      path.join(out, `${tag}.json`),
      JSON.stringify({ result: r, ...details }, null, 1),
    );
  }
  const called = alive.get(id);
  if (called !== undefined) r.aliveMs = Math.round(called - t0);
  const closing = performance.now();
  const since = () => performance.now() - closing;
  if (marionette) {
    await ask("return 1;");
    const c = m as MarionetteClient | null;
    if (c) {
      await within(
        c.send("Marionette:Quit", { flags: ["eAttemptQuit"] }).catch(() => {}),
        10_000,
      );
    }
  }
  while (processesNamed(name).length && since() < 30_000) {
    if (!marionette) {
      const { browser } = family(name);
      if (browser) await taskkill("/PID", String(browser));
    }
    await sleep(marionette ? 100 : 500);
  }
  r.closeMs = Math.round(since());
  if (processesNamed(name).length) {
    r.forced = true;
    await taskkill("/F", "/T", "/IM", name);
    await sleep(1000);
  }
  if (!r.stuck && logged) {
    for (const f of [...Deno.readDirSync(path.join(out, "logs"))]) {
      if (f.name.startsWith(tag)) {
        await Deno.remove(path.join(out, "logs", f.name)).catch(() => {});
      }
    }
  }
  return r;
}

// ------------------------------------------------------------------- run

const arms = arg("--exe", "").split(",").filter(Boolean).map((p) => {
  const at = p.indexOf("=");
  return [p.slice(0, at), path.resolve(p.slice(at + 1))] as const;
});
const end = performance.now() + Number(arg("--minutes", "45")) * 60_000;
for (const d of ["logs", "work"]) {
  Deno.mkdirSync(path.join(out, d), { recursive: true });
}
const profiles = new Map<string, string>();
const results: Result[] = [];
let n = 0;
for (let round = 0; performance.now() < end; round++) {
  const next = WAYS[round % WAYS.length];
  const cycle = Math.floor(round / WAYS.length);
  const way = next === "ui" ? UI[cycle % UI.length] : next;
  const order = arms.map((a) => ({ a, k: Math.random() }))
    .sort((x, y) => x.k - y.k).map((x) => x.a);
  for (const [arm, exe] of order) {
    const key = `${arm}-${way}`;
    const profile = profiles.get(key) ?? newProfile();
    profiles.set(key, profile);
    const r = await one(arm, exe, way, profile, ++n, cycle % 2 === 1);
    results.push(r);
    Deno.writeTextFileSync(
      path.join(out, "results.jsonl"),
      JSON.stringify(r) + "\n",
      { append: true },
    );
    if (r.forced) profiles.delete(key);
  }
}
for (const [arm] of arms) {
  for (const way of ["null", "pipe", "update", ...UI]) {
    const rs = results.filter((r) => r.arm === arm && r.way === way);
    const of = (bad: boolean) => rs.filter((r) => r.badSeen === bad);
    const stuck = (l: Result[]) => l.filter((r) => r.stuck).length;
    console.log(
      `[probe] ${arm} ${way}: ${stuck(rs)} stuck of ${rs.length}; ` +
        `bad handle ${stuck(of(true))}/${of(true).length}, ` +
        `none ${stuck(of(false))}/${of(false).length}; forced ${
          rs.filter((r) => r.forced).length
        }`,
    );
  }
}
Deno.exit(0);
