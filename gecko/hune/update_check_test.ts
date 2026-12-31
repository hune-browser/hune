// SPDX-License-Identifier: MPL-2.0
//
// The updater's check (hune/chrome/modules/HuneUpdate.sys.mjs, the very
// file Hune loads) run in Deno with the browser's services replaced by
// small fakes: a replayed manifest (signed before one already seen) is
// refused, and an install left out of a staged rollout removes a copy it
// had already downloaded, and with automatic updates off Check asks but
// downloads nothing before the yes, a download that breaks never leaves the
// check stuck, and an accepted update is finished at the next launch with
// automatic updates off. Its resource:// imports are pointed at the real
// HuneUpdateCore.mjs and at stand-ins for the build module (a test key)
// and the wallpaper module (readCapped).
//
//   deno test -A hune/update_check_test.ts

import { assert, assertEquals } from "@std/assert";
import { encodeBase64 } from "@std/encoding/base64";
import { toFileUrl } from "@std/path";
import { createHash } from "node:crypto";
import { cardModel } from "./chrome/modules/HuneUpdateCard.mjs";
import { pickFile } from "./chrome/modules/HuneUpdateCore.mjs";
import { type ReleaseBody, sign } from "./release.ts";

const SOURCE = new URL("./chrome/modules/HuneUpdate.sys.mjs", import.meta.url);
const CORE = new URL("./chrome/modules/HuneUpdateCore.mjs", import.meta.url);
const CARD = new URL("./chrome/modules/HuneUpdateCard.mjs", import.meta.url);
const PROFILE = "C:\\profile";
const UPDATE_DIR = `${PROFILE}\\hune-update`;
const SEQ = 1_800_000_000_000;

interface Updater {
  check(): Promise<void>;
  startup(): void;
  accept(): Promise<void>;
  restartToUpdate(): Promise<void>;
  readonly state: {
    status: string;
    version: string;
    security: boolean;
    manual?: boolean;
    page: string;
    checked: string;
  };
}

interface Run {
  prefs: Map<string, string | boolean>;
  updater?: Updater;
  removed: string[];
  /** The checks asked of the install script. */
  asked: string[][];
  /** Programs started: path, then arguments. */
  started: string[][];
  /** Folders created. */
  made: string[];
  fetched: string[];
  errors: string[];
  /** Files on disk, by path. */
  disk: Map<string, Uint8Array>;
  /** What the server answers from now on; null: it cannot be reached. */
  manifest: string | null;
  /** Another release, signed with the build's key (or with another). */
  publish(release: ReleaseBody, withKey?: Uint8Array): Promise<void>;
}

async function keys() {
  const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, [
    "sign",
    "verify",
  ]) as CryptoKeyPair;
  return {
    pkcs8: new Uint8Array(
      await crypto.subtle.exportKey("pkcs8", pair.privateKey),
    ),
    pub: encodeBase64(
      new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)),
    ),
  };
}

function body(version: string, seq: number, rollout?: number): ReleaseBody {
  const b: ReleaseBody = {
    product: "hune",
    version,
    date: "2026-12-06T12:00:00.000Z",
    seq,
    files: [{
      name: `Hune-${version}-windows-x86_64-portable.zip`,
      size: 1234,
      sha256: "a".repeat(64),
    }],
  };
  if (rollout !== undefined) b.rollout = rollout;
  return b;
}

let copies = 0;

/** A fresh copy of the updater (its state is per module), built for 1.0.0. */
async function loadUpdater(dir: string, publicKey: string): Promise<Updater> {
  const n = ++copies;
  const build = `${dir}/HuneBuild-${n}.mjs`;
  Deno.writeTextFileSync(
    build,
    `export const VERSION = "1.0.0";\nexport const PUBLIC_KEY = ${
      JSON.stringify(publicKey)
    };\nexport const PACKS = [];\n`,
  );
  const wallpaper = `${dir}/HuneWallpaper-${n}.mjs`;
  Deno.writeTextFileSync(
    wallpaper,
    "export async function readCapped(res) { return new Uint8Array(await res.arrayBuffer()); }\n",
  );
  let text = Deno.readTextFileSync(SOURCE);
  for (
    const [from, to] of [
      ["resource://hune-modules/HuneBuild.mjs", toFileUrl(build).href],
      [
        "resource://hune-modules/HuneWallpaper.sys.mjs",
        toFileUrl(wallpaper).href,
      ],
      ["resource://hune-modules/HuneUpdateCore.mjs", CORE.href],
      ["resource://hune-modules/HuneUpdateCard.mjs", CARD.href],
      [
        "resource://hune-modules/HuneWhatsNewCore.mjs",
        new URL("./chrome/modules/HuneWhatsNewCore.mjs", import.meta.url).href,
      ],
    ]
  ) {
    assert(text.includes(`"${from}"`), `HuneUpdate.sys.mjs imports ${from}`);
    text = text.replaceAll(`"${from}"`, `"${to}"`);
  }
  const file = `${dir}/HuneUpdate-${n}.sys.mjs`;
  Deno.writeTextFileSync(file, text);
  const module = await import(toFileUrl(file).href);
  return module.HuneUpdate as Updater;
}

/** Browser globals the check uses, faked; returns what it did. */
function fakeBrowser(
  manifest: string,
  prefs: Record<string, string | boolean>,
  platform = "win",
): Run {
  const run: Run = {
    prefs: new Map(Object.entries(prefs)),
    removed: [],
    made: [],
    started: [],
    asked: [],
    fetched: [],
    errors: [],
    disk: new Map(),
    manifest,
    publish: () => Promise.resolve(),
  };
  const g = globalThis as unknown as Record<string, unknown>;
  g.ChromeUtils = {
    defineESModuleGetters(lazy: Record<string, unknown>) {
      lazy.AppConstants = { platform };
    },
  };
  g.Services = {
    prefs: {
      getBoolPref: (name: string, fallback: boolean) =>
        run.prefs.has(name) ? run.prefs.get(name) : fallback,
      getStringPref: (name: string, fallback: string) =>
        run.prefs.has(name) ? run.prefs.get(name) : fallback,
      setStringPref: (name: string, value: string) =>
        run.prefs.set(name, value),
      clearUserPref: (name: string) => run.prefs.delete(name),
    },
    dirsvc: { get: () => ({ parent: { path: "C:\\Hune" } }) },
    locale: { appLocaleAsBCP47: "en-US" },
    wm: { getEnumerator: () => [] },
    obs: { notifyObservers() {}, addObserver() {} },
  };
  g.PathUtils = {
    profileDir: PROFILE,
    join: (...parts: string[]) => parts.join("\\"),
    filename: (p: string) => p.split("\\").at(-1),
  };
  g.Ci = { nsIFile: {}, nsICryptoHash: { SHA256: 4 } };
  g.Cc = {
    "@mozilla.org/security/hash;1": {
      createInstance: () => {
        const hash = createHash("sha256");
        return {
          init() {},
          update: (bytes: Uint8Array) => hash.update(bytes),
          finish: () => hash.digest().toString("latin1"),
        };
      },
    },
  };
  const under = (p: string) =>
    [...run.disk.keys()].filter((k) => k === p || k.startsWith(`${p}\\`));
  g.IOUtils = {
    exists: (p: string) => Promise.resolve(under(p).length > 0),
    makeDirectory: (p: string) => {
      run.made.push(p);
      return Promise.resolve();
    },
    stat: (p: string) => Promise.resolve({ size: run.disk.get(p)!.length }),
    read: (p: string) => Promise.resolve(run.disk.get(p)!),
    readUTF8: (p: string) =>
      Promise.resolve(new TextDecoder().decode(run.disk.get(p)!)),
    writeUTF8: (p: string, text: string) => {
      run.disk.set(p, new TextEncoder().encode(text));
      return Promise.resolve();
    },
    remove: (p: string) => {
      run.removed.push(p);
      for (const k of under(p)) run.disk.delete(k);
      return Promise.resolve();
    },
  };
  g.fetch = (url: string) => {
    run.fetched.push(String(url));
    return run.manifest === null
      ? Promise.reject(new TypeError("NetworkError"))
      : Promise.resolve(new Response(run.manifest));
  };
  return run;
}

/** The parts only Linux and macOS tests need: a download, a restart. */
function fakeSystem(run: Run, options: Options) {
  const g = globalThis as unknown as Record<string, Record<string, unknown>>;
  const app = options.app ?? "/Applications/Hune.app";
  const contents = { parent: { path: app } };
  const exe = options.platform === "macosx"
    ? {
      leafName: "hune",
      parent: { path: `${app}/Contents/MacOS`, parent: contents },
    }
    : { leafName: "hune-bin", parent: { path: "/home/u/Hune" } };
  if (options.platform && options.platform !== "win") {
    g.Services.dirsvc = { get: () => exe };
  }
  g.IOUtils.write = (p: string, bytes: Uint8Array) => {
    run.disk.set(p, bytes.slice());
    return Promise.resolve();
  };
  g.IOUtils.move = (from: string, to: string) => {
    run.disk.set(to, run.disk.get(from)!);
    run.disk.delete(from);
    return Promise.resolve();
  };
  g.IOUtils.getChildren = () => Promise.resolve([]);
  const fetchText = g.fetch as unknown as (url: string) => Promise<Response>;
  (g as Record<string, unknown>).fetch = (url: string) => {
    if (String(url).endsWith("hune-release.json") || !options.archive) {
      return fetchText(url);
    }
    run.fetched.push(String(url));
    return Promise.resolve(new Response(options.archive.slice()));
  };
  const observers = new Map<string, { observe(): void }>();
  g.Services.obs = {
    notifyObservers() {},
    addObserver: (o: { observe(): void }, topic: string) =>
      observers.set(topic, o),
    removeObserver() {},
  };
  g.Services.appinfo = {
    processID: 4242,
    XPCOMABI: options.abi ?? "x86_64-gcc3",
  };
  g.Services.startup = {
    shuttingDown: false,
    quit() {
      (g.Services.startup as { shuttingDown: boolean }).shuttingDown = true;
      observers.get("quit-application-granted")?.observe();
    },
  };
  g.Ci.nsIAppStartup = { eAttemptQuit: 2 };
  let program = "";
  g.Cc["@mozilla.org/supports-PRBool;1"] = {
    createInstance: () => ({ data: false }),
  };
  g.Cc["@mozilla.org/file/local;1"] = {
    createInstance: () => ({ initWithPath: (p: string) => program = p }),
  };
  g.Cc["@mozilla.org/process/util;1"] = {
    createInstance: () => ({
      init() {},
      exitValue: options.refused ? 1 : 0,
      runw: (_b: boolean, args: string[]) =>
        run.started.push([program, ...args]),
      runwAsync(
        args: string[],
        _n: number,
        observer: { observe(s: null, topic: string): void },
      ) {
        run.asked.push([program, ...args]);
        observer.observe(null, "process-finished");
      },
    }),
  };
}

interface Options {
  /** The check of a launch (startup()), not the Check button. */
  atLaunch?: boolean;
  /** What is on disk before the check. */
  disk?: Record<string, Uint8Array>;
  /** The file being downloaded cannot be touched (locked by another program). */
  brokenDisk?: boolean;
  /** AppConstants.platform; "win" by default. */
  platform?: string;
  /** Sign the manifest with another key than the build's. */
  forged?: boolean;
  /** Served for every address but the manifest's. */
  archive?: Uint8Array;
  /** The install script's check refuses the install folder. */
  refused?: boolean;
  /** The processor (XPCOMABI). */
  abi?: string;
  /** macOS: where Hune.app is. */
  app?: string;
}

async function withUpdater(
  release: ReleaseBody,
  prefs: Record<string, string | boolean>,
  after?: (updater: Updater, run: Run) => Promise<void>,
  options: Options = {},
): Promise<Run & { status: string }> {
  const dir = Deno.makeTempDirSync({ prefix: "hune-update-check-" });
  const realFetch = globalThis.fetch;
  const realError = console.error;
  const realInfo = console.info;
  try {
    const k = await keys();
    const signer = options.forged ? (await keys()).pkcs8 : k.pkcs8;
    const text = JSON.stringify(await sign(release, signer));
    const run = fakeBrowser(text, {
      "hune.update.baseUrl": "https://dl.example.org/updates/",
      "hune.update.manifest": "",
      ...prefs,
    }, options.platform);
    run.disk = new Map(Object.entries(options.disk ?? {}));
    fakeSystem(run, options);
    if (options.brokenDisk) {
      const io = (globalThis as unknown as {
        IOUtils: { remove(p: string): Promise<void> };
      }).IOUtils;
      const remove = io.remove;
      io.remove = (p) =>
        p.endsWith(".part")
          ? Promise.reject(new Error("disk error"))
          : remove(p);
    }
    run.publish = async (r, withKey = k.pkcs8) => {
      run.manifest = JSON.stringify(await sign(r, withKey));
    };
    console.error = (...a: unknown[]) => run.errors.push(a.join(" "));
    console.info = () => {};
    const updater = await loadUpdater(dir, k.pub);
    if (options.atLaunch) {
      updater.startup();
      await new Promise((r) => setTimeout(r, 50));
    } else {
      await updater.check();
    }
    await after?.(updater, run);
    return { ...run, status: updater.state.status };
  } finally {
    globalThis.fetch = realFetch;
    console.error = realError;
    console.info = realInfo;
    Deno.removeSync(dir, { recursive: true });
  }
}

const check = (
  release: ReleaseBody,
  prefs: Record<string, string | boolean>,
  after?: (updater: Updater, run: Run) => Promise<void>,
  options?: Options,
) => withUpdater(release, prefs, after, options);

Deno.test("held back by a staged rollout: a copy already downloaded is removed", async () => {
  // Drawn 80 for 1.1.0, which is now at 0 % (stopped) or 10 %.
  for (const rollout of [0, 10]) {
    const run = await check(body("1.1.0", SEQ, rollout), {
      "hune.update.rolloutDraw": "1.1.0:80",
    });
    assertEquals(run.status, "idle");
    assertEquals(run.removed, [UPDATE_DIR], `rollout ${rollout}`);
    assertEquals(run.fetched.length, 1, "only the manifest was read");
  }
});

Deno.test("replay: a manifest signed before one already seen is refused", async () => {
  const older = await check(body("1.1.0", SEQ, 100), {
    "hune.update.seq": String(SEQ + 1),
  });
  assertEquals(older.status, "failed");
  assert(older.errors.some((e) => e.includes("signed before one already")));
  assertEquals(older.prefs.get("hune.update.seq"), String(SEQ + 1));
  assertEquals(older.fetched.length, 1, "nothing downloaded");
  assertEquals(older.removed, []);

  // The same manifest again (equal seq) is fine; a newer one raises it.
  const same = await check(body("0.9.0", SEQ), {
    "hune.update.seq": String(SEQ),
  });
  assertEquals(same.status, "idle");
  const newer = await check(body("0.9.0", SEQ + 5), {
    "hune.update.seq": String(SEQ),
  });
  assertEquals(newer.status, "idle");
  assertEquals(newer.prefs.get("hune.update.seq"), String(SEQ + 5));
  // A first check keeps what it saw.
  const first = await check(body("0.9.0", SEQ), {});
  assertEquals(first.prefs.get("hune.update.seq"), String(SEQ));
});

/** What was fetched but the manifest. */
function downloads(run: Run): string[] {
  return run.fetched.filter((u) => !u.endsWith("/hune-release.json"));
}

Deno.test("#132 the yes reads the manifest again: a release withdrawn since is not installed", async () => {
  await check(body("1.1.0", SEQ, 100), {}, async (updater, run) => {
    assertEquals(updater.state.status, "offered");
    await run.publish(body("1.1.0", SEQ + 1, 0));
    await updater.accept();
    assertEquals(downloads(run), []);
    assertEquals(updater.state.status, "idle");
    assert(run.removed.includes(UPDATE_DIR), "no copy is kept");
  });
});

Deno.test("#132 the yes is for one version: one published since is offered in its turn", async () => {
  await check(body("1.1.0", SEQ, 100), {}, async (updater, run) => {
    await run.publish(body("1.1.1", SEQ + 1, 100));
    await updater.accept();
    assertEquals(downloads(run), []);
    assertEquals(updater.state.status, "offered");
    assertEquals(updater.state.version, "1.1.1");
    await updater.accept();
    assertEquals(downloads(run).length > 0, true);
    assert(downloads(run).every((u) => u.includes("1.1.1")));
  });
});

Deno.test("#132 the yes checks the signature and the order again, and says when it cannot", async () => {
  await check(body("1.1.0", SEQ, 100), {}, async (updater, run) => {
    await run.publish(body("1.1.0", SEQ + 1, 100), (await keys()).pkcs8);
    await updater.accept();
    assertEquals(downloads(run), []);
    assertEquals(updater.state.status, "failed");
  });
  await check(body("1.1.0", SEQ, 100), {}, async (updater, run) => {
    await run.publish(body("1.1.0", SEQ - 1, 100));
    await updater.accept();
    assertEquals(downloads(run), []);
    assertEquals(updater.state.status, "failed");
  });
  // Offline: the user asked, so the card says it failed ("Try again").
  await check(body("1.1.0", SEQ, 100), {}, async (updater, run) => {
    run.manifest = null;
    await updater.accept();
    assertEquals(downloads(run), []);
    assertEquals(updater.state.status, "failed");
  });
});

Deno.test("#132 a yes counts with automatic checks turned off since the offer", async () => {
  await check(body("1.1.0", SEQ, 100), {}, async (updater, run) => {
    run.prefs.set("hune.update.enabled", false);
    await updater.accept();
    assert(downloads(run).length, "the download starts");
  });
});

Deno.test("#132 a newer release is offered and nothing is downloaded before the yes", async () => {
  const release = body("1.1.0", SEQ, 100);
  const asked = await check(release, {}, async (updater, run) => {
    assertEquals(updater.state.status, "offered");
    assertEquals(updater.state.security, false);
    assertEquals(
      run.fetched,
      ["https://dl.example.org/updates/hune-release.json"],
      "only the manifest was read before the yes",
    );
    // The yes: the download starts (here it fails on the fake bytes).
    await updater.accept();
    assert(downloads(run).length, "the download starts after the yes");
  });
  assertEquals(asked.status, "failed");

  // Download updates without asking: no offer, the download starts at once.
  const auto = await check(
    release,
    { "hune.update.auto": true },
  );
  assert(auto.fetched.length > 1, "automatic download starts by itself");
  assert(auto.status !== "offered");
});

Deno.test("#132 a security release stays flagged while it waits for the yes", async () => {
  const release = {
    ...body("1.1.0", SEQ, 100),
    changes: {
      lines: {
        en: [{ type: "security", text: "Fixes a flaw in the PDF viewer" }],
      },
    },
  } as ReleaseBody;
  await check(release, {}, (updater, run) => {
    assertEquals(updater.state.status, "offered");
    assertEquals(updater.state.security, true);
    assertEquals(run.fetched.length, 1);
    return Promise.resolve();
  });
});

Deno.test("#132 a version the user said yes to is not asked again at the next launch", async () => {
  const release = body("1.1.0", SEQ, 100);
  const accepted = await check(
    release,
    { "hune.update.accepted": "1.1.0" },
  );
  assert(accepted.status !== "offered", "already accepted");
  assert(accepted.fetched.length > 1, "it goes on: staged files are checked");
  // Another version asks again.
  const other = await check(release, { "hune.update.accepted": "1.0.9" });
  assertEquals(other.status, "offered");
  // The yes is remembered.
  await check(release, {}, async (updater, run) => {
    await updater.accept();
    assertEquals(run.prefs.get("hune.update.accepted"), "1.1.0");
  });
});

Deno.test("automatic updates off: nothing is asked at launch", async () => {
  await withUpdater(
    body("1.1.0", SEQ),
    { "hune.update.enabled": false },
    (_updater, run) => {
      assertEquals(run.fetched, []);
      return Promise.resolve();
    },
    { atLaunch: true },
  );
});

Deno.test("automatic updates off: Check offers, downloads only after the yes, the setting stays off", async () => {
  // Also with "without asking" on: it is for automatic updates.
  for (const auto of [false, true]) {
    await check(body("1.1.0", SEQ, 100), {
      "hune.update.enabled": false,
      "hune.update.auto": auto,
    }, async (updater, run) => {
      assertEquals(updater.state.status, "offered");
      assertEquals(downloads(run), []);
      await updater.accept();
      assert(downloads(run).length, "the download starts after the yes");
      assertEquals(run.prefs.get("hune.update.enabled"), false);
    });
  }
});

Deno.test("#366 a download that breaks ends in failed, and Check works again", async () => {
  // The user said yes in an earlier launch; the disk then refuses the file.
  await check(
    body("1.1.0", SEQ, 100),
    { "hune.update.accepted": "1.1.0" },
    async (updater, run) => {
      assertEquals(updater.state.status, "failed");
      assert(
        run.errors.some((e) => e.includes("disk error")),
        run.errors.join(),
      );
      const before = run.fetched.length;
      await updater.check();
      assert(run.fetched.length > before, "a second check asks the server");
    },
    { brokenDisk: true },
  );
});

/** A release whose zip is these bytes, and the copy downloaded for it. */
function downloaded(version: string) {
  const zip = new TextEncoder().encode(`zip of ${version}`);
  const release = body(version, SEQ, 100);
  release.files[0].size = zip.length;
  release.files[0].sha256 = createHash("sha256").update(zip).digest("hex");
  return {
    release,
    disk: { [`${UPDATE_DIR}\\${release.files[0].name}`]: zip },
  };
}

Deno.test("#366 automatic updates off: an accepted update not installed yet is ready again at the next launch", async () => {
  const { release, disk } = downloaded("1.1.0");
  await withUpdater(
    release,
    { "hune.update.enabled": false, "hune.update.accepted": "1.1.0" },
    (updater, run) => {
      assertEquals(updater.state.status, "ready");
      assertEquals(updater.state.version, "1.1.0");
      assertEquals(downloads(run), [], "the copy on disk is used");
      assertEquals(run.prefs.get("hune.update.enabled"), false);
      return Promise.resolve();
    },
    { atLaunch: true, disk },
  );
});

Deno.test("#366 automatic updates off: a launch asks nothing without an accepted update waiting", async () => {
  const { release, disk } = downloaded("1.1.0");
  for (
    const [why, accepted, onDisk] of [
      ["a copy downloaded without a yes", "", disk],
      ["the accepted version is installed", "1.0.0", disk],
      ["the accepted release was withdrawn", "1.1.0", {}],
    ] as const
  ) {
    await withUpdater(
      release,
      { "hune.update.enabled": false, "hune.update.accepted": accepted },
      (updater, run) => {
        assertEquals(run.fetched, [], why);
        assertEquals(updater.state.status, "idle", why);
        return Promise.resolve();
      },
      { atLaunch: true, disk: onDisk },
    );
  }
});

Deno.test("#366 automatic updates off: a newer release than the accepted one is offered once", async () => {
  const { disk } = downloaded("1.1.0");
  await withUpdater(
    body("1.1.1", SEQ, 100),
    { "hune.update.enabled": false, "hune.update.accepted": "1.1.0" },
    (updater, run) => {
      assertEquals(updater.state.status, "offered");
      assertEquals(updater.state.version, "1.1.1");
      assertEquals(downloads(run), []);
      // The yes was for 1.1.0: the next launch asks nothing.
      assertEquals(run.prefs.has("hune.update.accepted"), false);
      return Promise.resolve();
    },
    { atLaunch: true, disk },
  );
});

Deno.test("#366 automatic updates off: an accepted update that failed to install is told once, then launches ask nothing", async () => {
  const { release, disk } = downloaded("1.1.0");
  const log = new TextEncoder().encode("start\r\nfailed: nothing changed\r\n");
  const first = await withUpdater(
    release,
    {
      "hune.update.enabled": false,
      "hune.update.accepted": "1.1.0",
      "hune.update.attempted": "1.1.0",
      "hune.update.page": "https://example.org/releases",
    },
    undefined,
    { atLaunch: true, disk: { ...disk, [`${UPDATE_DIR}\\install.log`]: log } },
  );
  assertEquals(first.status, "available", "the installer is offered");
  const next = await withUpdater(
    release,
    Object.fromEntries(first.prefs),
    undefined,
    { atLaunch: true, disk },
  );
  assertEquals(next.fetched, []);
  assertEquals(next.status, "idle");
});

const ARCHIVE = new TextEncoder().encode("a stand-in for the archive");
const SHA = createHash("sha256").update(ARCHIVE).digest("hex");

/** A release with the three systems' files, Windows' as it always was. */
function systems(sha256 = SHA): ReleaseBody {
  const b = body("1.1.0", SEQ, 100);
  for (const name of ["linux-x86_64.tar.xz", "macos-universal.zip"]) {
    b.files.push({
      name: `Hune-1.1.0-${name}`,
      size: ARCHIVE.length,
      sha256,
    });
  }
  return b;
}

const PAGE = "https://hunebrowser.app/download";

for (
  const [platform, os, file, root] of [
    ["linux", "linux", "Hune-1.1.0-linux-x86_64.tar.xz", "/home/u/Hune"],
    [
      "macosx",
      "macos",
      "Hune-1.1.0-macos-universal.zip",
      "/Applications/Hune.app",
    ],
  ]
) {
  Deno.test(`#155 ${platform}: downloads its archive on a yes, installs it on restart`, async () => {
    await check(systems(), {}, async (updater, run) => {
      assertEquals(updater.state.status, "offered");
      assertEquals(downloads(run), []);
      // The script was asked about the install folder before any download.
      const [[shell, , ...question]] = run.asked;
      assertEquals([shell, ...question], [
        "/bin/sh",
        "check",
        root,
        PROFILE,
        os,
      ]);
      await updater.accept();
      assertEquals(updater.state.status, "ready");
      assertEquals(downloads(run), [`https://dl.example.org/updates/${file}`]);
      await updater.restartToUpdate();
      const [[program, script, ...args]] = run.started;
      assertEquals(program, "/bin/sh");
      assert(script.endsWith("hune-update.sh"));
      assert(run.disk.has(script));
      assertEquals(args.slice(0, 2), ["4242", root]);
      assert(args[2].endsWith(file));
      assertEquals(args[3], SHA);
      assertEquals(args.slice(6), ["1.1.0", os]);
    }, { platform, archive: ARCHIVE });
  });

  Deno.test(`#155 ${platform}: an archive with another hash is not kept`, async () => {
    await check(systems("b".repeat(64)), {}, async (updater, run) => {
      await updater.accept();
      assertEquals(updater.state.status, "failed");
      assert([...run.disk.keys()].every((k) => k.endsWith("hune-update.sh")));
      assertEquals(run.started, []);
    }, { platform, archive: ARCHIVE });
  });

  Deno.test(`#155 ${platform}: where Hune cannot replace itself, or has no file, the download page`, async () => {
    for (
      const [release, refused] of [
        [systems(), true],
        [body("1.1.0", SEQ, 100), false],
      ] as const
    ) {
      await check(release, {
        "hune.update.auto": true,
        "hune.update.page": "https://example.org/elsewhere",
      }, (updater, run) => {
        assertEquals(updater.state.status, "available");
        assertEquals(updater.state.page, PAGE);
        assertEquals(downloads(run), []);
        // Only the script it asked.
        assert([...run.disk.keys()].every((k) => k.endsWith("hune-update.sh")));
        const card = cardModel(updater.state, "en-US", false)!;
        assertEquals(card.text, "", "no installer to speak of");
        assertEquals(card.actions.map(([a]) => a), ["later", "download"]);
        return Promise.resolve();
      }, { platform, refused, archive: ARCHIVE });
    }
  });

  Deno.test(`#155 ${platform}: a manifest signed by another key shows nothing`, async () => {
    await check(systems(), {}, (updater, run) => {
      assertEquals(updater.state.status, "failed");
      assertEquals(cardModel(updater.state, "en-US", false), null);
      assertEquals(downloads(run), []);
      return Promise.resolve();
    }, { platform, forged: true, atLaunch: true, archive: ARCHIVE });
  });
}

Deno.test("#155 macOS: an app run from a read-only copy (App Translocation) is not replaced", async () => {
  await check(systems(), {}, (updater) => {
    assertEquals(updater.state.status, "available");
    assertEquals(updater.state.page, PAGE);
    return Promise.resolve();
  }, {
    platform: "macosx",
    app: "/private/var/folders/x/AppTranslocation/1/d/Hune.app",
  });
});

Deno.test("#155 Windows still picks its zip from a manifest with the three systems", async () => {
  await check(systems(), {}, (updater) => {
    assertEquals(updater.state.status, "offered");
    assert(!updater.state.manual);
    return Promise.resolve();
  });
  const release = systems() as Parameters<typeof pickFile>[0];
  assertEquals(pickFile(release), release.files[0]);
  assertEquals(pickFile(release, "linux"), release.files[1]);
  assertEquals(pickFile(release, "macos"), release.files[2]);
});

Deno.test("#155 Linux on another processor: announced, never downloaded", async () => {
  await check(systems(), {}, (updater, run) => {
    assertEquals(updater.state.status, "available");
    assertEquals(downloads(run), []);
    return Promise.resolve();
  }, { platform: "linux", abi: "aarch64-gcc3" });
});

Deno.test("#155 the new version asks the script to remove the one it replaced", async () => {
  const work = "/home/u/Hune.hune-update";
  const marked = { [`${work}\\.hune-update`]: new Uint8Array(0) };
  for (const disk of [marked, {} as typeof marked]) {
    await check(systems(), { "hune.update.enabled": false }, (_u, run) => {
      assertEquals(
        run.asked.map(([sh, , ...args]) => [sh, ...args]),
        Object.keys(disk).length
          ? [["/bin/sh", "clean", "/home/u/Hune", "linux"]]
          : [],
      );
      return Promise.resolve();
    }, { platform: "linux", atLaunch: true, disk });
  }
});

Deno.test("#155 an update put off is tried again; a failed one is not", async () => {
  for (
    const [line, failed] of [["later: busy", undefined], ["failed: x", "1.1.0"]]
  ) {
    await check(systems(), { "hune.update.attempted": "1.1.0" }, (_u, run) => {
      assertEquals(run.prefs.get("hune.update.failedVersion"), failed);
      assertEquals(run.prefs.get("hune.update.attempted"), undefined);
      return Promise.resolve();
    }, {
      platform: "linux",
      disk: {
        [`${UPDATE_DIR}\\install.log`]: new TextEncoder().encode(
          `start\n${line}\n`,
        ),
      },
    });
  }
});
