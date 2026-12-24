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
  readonly state: { status: string; version: string; security: boolean };
}

interface Run {
  prefs: Map<string, string | boolean>;
  updater?: Updater;
  removed: string[];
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
): Run {
  const run: Run = {
    prefs: new Map(Object.entries(prefs)),
    removed: [],
    fetched: [],
    errors: [],
    disk: new Map(),
    manifest,
    publish: () => Promise.resolve(),
  };
  const g = globalThis as unknown as Record<string, unknown>;
  g.ChromeUtils = {
    defineESModuleGetters(lazy: Record<string, unknown>) {
      lazy.AppConstants = { platform: "win" };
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
    makeDirectory: () => Promise.resolve(),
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

interface Options {
  /** The check of a launch (startup()), not the Check button. */
  atLaunch?: boolean;
  /** What is on disk before the check. */
  disk?: Record<string, Uint8Array>;
  /** The file being downloaded cannot be touched (locked by another program). */
  brokenDisk?: boolean;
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
    const text = JSON.stringify(await sign(release, k.pkcs8));
    const run = fakeBrowser(text, {
      "hune.update.baseUrl": "https://dl.example.org/updates/",
      "hune.update.manifest": "",
      ...prefs,
    });
    run.disk = new Map(Object.entries(options.disk ?? {}));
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
