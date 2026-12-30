// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: a profile made by the previous release, opened by
// this build, loses nothing. Every other check starts from a profile the
// build under test made itself.
//   upgrade           the previous release fills a new profile with invented
//                     data (qa-upgrade-scripts.ts): spaces with shared and
//                     with their own cookies, pinned tabs, folders, a split
//                     view, sleeping tabs, two windows, settings away from
//                     their defaults, bookmarks, history, cookies, site data,
//                     saved passwords, an extension allowed in private
//                     windows, downloads, site permissions. It is read back
//                     item by item: when made, after a restart of the previous
//                     release (what that release loses by itself is not the
//                     upgrade's: details.ownLosses), at the first start of this
//                     build, and after two more restarts. A page, a card or a
//                     bar that opens by itself is a finding too, except the
//                     What's new page of a new version.
//   upgrade-variants  saved passwords under a primary password; each compact
//                     mode, icons only, the address in the side panel.
//
// The previous release is the latest published one, downloaded and checked
// against its signed manifest, or `qa.ts --old <Hune folder>`. Local pages
// only, no update server but the check's own (404). Windows only.

import * as path from "@std/path";
import { zipSync } from "fflate";
import { decodeBase64 } from "@std/encoding/base64";
import { encodeHex } from "@std/encoding/hex";
import {
  arg,
  type Finding,
  finding,
  IS_WINDOWS,
  OUT,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";
import { type SignedRelease, verify } from "./release.ts";
import * as S from "./qa-upgrade-scripts.ts";

const EXT = "qa-upgrade@hune.test";
const EXT_NAME = "Hune QA upgrade";
const WIDGET = "qa-upgrade_hune_test-browser-action";
const PRIMARY = "Vent-du-Large 7";

type M = Session["m"];
type Json = Record<string, unknown>;

export interface TabRead {
  url: string;
  title: string;
  space: string | null;
  uc: number;
  pinned: boolean;
  hidden: boolean;
  asleep: boolean;
  front: boolean;
  neverSleep: boolean;
  folder: string | null;
  split: string[] | null;
}

export interface WindowRead {
  space: string | null;
  tabs: TabRead[];
  folders: Json[];
  layout: Json;
}

export interface Snapshot {
  windows: WindowRead[];
  profile: Json;
  stores: Json;
  private: Json;
  surprises: Json;
}

/** One item of the comparison: what it is, and how it differs. */
export interface Loss {
  item: string;
  lost?: unknown;
  changed?: { from: unknown; to: unknown };
}

/**
 * Prefs that Firefox or Hune write by themselves (dates, counters, caches):
 * a change says nothing about the user's settings.
 */
export const OWN_STATE = new RegExp(
  "^(" + [
    "app\\.(normandy|update)\\.",
    "browser\\.(aboutwelcome|contextual-services|laterrun|pagethumbnails|region|rights|slowStartup|uiCustomization)\\.",
    "browser\\.(newtabpage\\.(activity|storageVersion)|safebrowsing\\.provider|sessionstore\\.upgradeBackup)",
    "browser\\.search\\.(region|totalSearches|serp)",
    "browser\\.startup\\.(lastCold|homepage_override)",
    "(datareporting|distribution|dom\\.push|gfx|idle|marionette|media\\.gmp|network\\.trr\\.blocklist|nimbus|sanity-test|security\\.sandbox|storage\\.vacuum)",
    "extensions\\.(blocklist|databaseSchema|getAddons|last|pendingOperations|quarantined|signatureCheckpoint|systemAddonSet|webcompat|webextensions\\.uuids)",
    "privacy\\.(bounceTrackingProtection|purge_trackers|sanitize\\.pending)",
    "services\\.(settings|sync)\\.",
    "toolkit\\.(startup|telemetry|profiles)\\.",
    "hune\\.(features|loader)\\.",
    "hune\\.(commandPalette\\.selectableCommands|defaultReminder\\.launches|favicons\\.autoLast|newtab\\.weather\\.cache|packs\\.checked|tabs\\.autoUnload\\.stats|usage\\.|wallpaper\\.photos|whatsNew\\.seenVersion|window\\.firstSize)",
    "hune\\.update\\.(accepted|attempted|failedVersion|notes|pendingWhatsNew|rolloutDraw|seq)",
  ].join("|") + ")",
);

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/** Keys lost or changed between two flat objects; added keys are no loss. */
export function lostKeys(item: string, from: Json, to: Json): Loss[] {
  const out: Loss[] = [];
  for (const [k, v] of Object.entries(from)) {
    if (!(k in to)) out.push({ item: `${item}: ${k}`, lost: v });
    else if (!same(v, to[k])) {
      out.push({ item: `${item}: ${k}`, changed: { from: v, to: to[k] } });
    }
  }
  return out;
}

/** Entries of a list that are gone, and the list's order when none is. */
export function lostEntries(
  item: string,
  from: unknown[],
  to: unknown[],
): Loss[] {
  const left = to.map((x) => JSON.stringify(x));
  const out: Loss[] = [];
  for (const x of from) {
    const i = left.indexOf(JSON.stringify(x));
    if (i < 0) out.push({ item, lost: x });
    else left.splice(i, 1);
  }
  for (const x of left) {
    out.push({
      item: `${item}, new`,
      changed: { from: null, to: JSON.parse(x) },
    });
  }
  if (!out.length && !same(from, to)) {
    out.push({ item: `${item}, order`, changed: { from, to } });
  }
  return out;
}

/** The user's own pages of a window: Hune's and blank ones come and go. */
const pagesOf = (w: WindowRead) => w.tabs.filter((t) => /^https?:/.test(t.url));

/**
 * What a restart may change in a tab: a background tab comes back asleep
 * until it is opened. A sleeping tab that wakes by itself is a loss.
 */
function tabForm(t: TabRead): Json {
  const { asleep: _, front: __, ...rest } = t;
  return rest as unknown as Json;
}

export function windowLosses(from: WindowRead[], to: WindowRead[]): Loss[] {
  const key = (w: WindowRead) => pagesOf(w).map((t) => t.url).sort().join(" ");
  const order = (x: WindowRead, y: WindowRead) =>
    key(x) < key(y) ? -1 : key(x) > key(y) ? 1 : 0;
  const a = [...from].sort(order);
  const b = [...to].sort(order);
  if (a.length !== b.length) {
    return [{
      item: "windows",
      changed: {
        from: a.map((w) => pagesOf(w).map((t) => t.url)),
        to: b.map((w) => pagesOf(w).map((t) => t.url)),
      },
    }];
  }
  const out: Loss[] = [];
  a.forEach((w, i) => {
    const at = `window ${i + 1}`;
    const n = b[i];
    if (w.space !== n.space) {
      out.push({
        item: `${at}: space in front`,
        changed: { from: w.space, to: n.space },
      });
    }
    // The What's new page of a new version opens in front, once.
    const front = (x: WindowRead) => x.tabs.find((t) => t.front)?.url;
    if (front(w) !== front(n) && front(n) !== "about:whatsnew") {
      out.push({
        item: `${at}: tab in front`,
        changed: { from: front(w), to: front(n) },
      });
    }
    out.push(
      ...lostEntries(
        `${at}: tab`,
        pagesOf(w).map(tabForm),
        pagesOf(n).map(tabForm),
      ),
    );
    const slept = pagesOf(w).filter((t) => t.asleep).map((t) => t.url);
    for (const t of pagesOf(n)) {
      if (slept.includes(t.url) && !t.asleep && !t.front) {
        out.push({ item: `${at}: sleeping tab woke up`, lost: t.url });
      }
    }
    out.push(...lostEntries(`${at}: folder`, w.folders, n.folders));
    out.push(...lostKeys(`${at}: layout`, w.layout, n.layout));
  });
  return out;
}

/** Everything of `from` that `to` lost or changed. */
export function losses(from: Snapshot, to: Snapshot): Loss[] {
  const out = windowLosses(from.windows, to.windows);
  const p = from.profile, q = to.profile;
  for (const [k, v] of Object.entries(p)) {
    if (["hunePrefs", "inForce", "closedTabs"].includes(k)) continue;
    if (k === "userPrefs") {
      const own = Object.fromEntries(
        Object.entries(v as Json).filter(([n]) => !OWN_STATE.test(n)),
      );
      const now = { ...(q.inForce as Json), ...(q[k] as Json) };
      out.push(...lostKeys("setting", own, now));
    } else if (Array.isArray(v)) {
      out.push(...lostEntries(k, v, q[k] as unknown[]));
    } else if (v && typeof v === "object") {
      out.push(...lostKeys(k, v as Json, (q[k] ?? {}) as Json));
    } else if (!same(v, q[k])) {
      out.push({ item: k, changed: { from: v, to: q[k] } });
    }
  }
  if (Number(q.closedTabs) < Number(p.closedTabs)) {
    out.push({
      item: "closed tabs to reopen",
      changed: { from: p.closedTabs, to: q.closedTabs },
    });
  }
  out.push(...lostKeys("site data", from.stores, to.stores));
  // Shown in private windows before: still shown (1.0.3 did not always, #201).
  const worked = Object.entries(from.private).filter(([, v]) => v === true);
  out.push(
    ...lostKeys(
      "extension in private",
      Object.fromEntries(worked),
      to.private,
    ),
  );
  return out;
}

/** What opened by itself since the last start: Hune's pages, cards, bars. */
export function surprises(from: Snapshot, to: Snapshot): Loss[] {
  return Object.keys(to.surprises).flatMap((k) =>
    lostEntries(
      `shows by itself: ${k}`,
      from.surprises[k] as unknown[],
      to.surprises[k] as unknown[],
    ).filter((l) =>
      l.item.endsWith(", new") && l.changed?.to !== "about:whatsnew"
    )
  );
}

/** Hune's settings nobody touched whose value this build changes. */
export function changedDefaults(from: Snapshot, to: Snapshot): Loss[] {
  const user = from.profile.userPrefs as Json;
  const old = from.profile.hunePrefs as Json;
  const now = to.profile.hunePrefs as Json;
  return Object.keys(old)
    .filter((n) => !(n in user) && n in now && !same(old[n], now[n]))
    .filter((n) => !OWN_STATE.test(n))
    .map((n) => ({
      item: `default: ${n}`,
      changed: { from: old[n], to: now[n] },
    }));
}

async function chrome<T>(
  m: M,
  script: string,
  args: unknown[] = [],
): Promise<T> {
  await m.setContext("chrome");
  return await m.executeScript(script, args) as T;
}

/** An unsigned extension with a button that says what its storage held. */
function xpi(dir: string): string {
  const enc = new TextEncoder();
  const file = path.join(dir, "qa-upgrade.xpi");
  Deno.writeFileSync(
    file,
    zipSync({
      "manifest.json": enc.encode(JSON.stringify({
        manifest_version: 2,
        name: EXT_NAME,
        version: "1.0",
        browser_specific_settings: { gecko: { id: EXT } },
        permissions: ["storage"],
        background: { scripts: ["bg.js"] },
        browser_action: { default_title: EXT_NAME, default_icon: "icon.svg" },
      })),
      "bg.js": enc.encode(`
        browser.runtime.onInstalled.addListener((d) => {
          if (d.reason === "install") browser.storage.local.set({ note: "kept-since-install" }).then(show);
        });
        async function show() {
          const { note } = await browser.storage.local.get("note");
          browser.browserAction.setTitle({ title: "note: " + (note || "none") });
        }
        show();`),
      "icon.svg": enc.encode(
        '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="#c0392b"/></svg>',
      ),
    }),
  );
  return file;
}

/** The pages, the files to download, and a 404 for the update server. */
function pages() {
  return Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    (req) => {
      const p = new URL(req.url).pathname;
      if (p === "/file/report.txt") {
        return new Response("invented report\n", {
          headers: { "content-type": "application/octet-stream" },
        });
      }
      if (p === "/file/slow.bin") {
        let timer: ReturnType<typeof setInterval> | undefined;
        return new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(new Uint8Array(64 * 1024));
              timer = setInterval(() => {
                try {
                  c.enqueue(new Uint8Array(1024));
                } catch {
                  clearInterval(timer);
                }
              }, 200);
            },
            cancel: () => clearInterval(timer),
          }),
          {
            headers: {
              "content-type": "application/octet-stream",
              "content-length": String(8 * 1024 * 1024),
              "accept-ranges": "bytes",
              "etag": '"slow"',
            },
          },
        );
      }
      if (p.startsWith("/updates/") || p === "/favicon.ico") {
        return new Response("not found", { status: 404 });
      }
      if (p === "/store") {
        return new Response(S.STORE_PAGE, {
          headers: { "content-type": "text/html" },
        });
      }
      return new Response(
        `<!doctype html><title>${p.slice(1)}</title><p>upgrade check</p>`,
        { headers: { "content-type": "text/html" } },
      );
    },
  );
}

const FIRST = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "intl.locale.requested": "en-US",
  // The extension is built here, unsigned (the runtime allows it).
  "xpinstall.signatures.required": false,
};

interface Run {
  old: string;
  bin: string;
  base: string;
  profile: string;
}

async function startOn(r: Run, bin: string, first = false): Promise<Session> {
  const s = await start(bin, {
    profile: r.profile,
    prefs: {
      ...(first ? FIRST : {}),
      "hune.update.baseUrl": `${r.base}/updates/`,
      "hune.packs.baseUrl": `${r.base}/updates/packs/`,
    },
  });
  await sleep(6000);
  return s;
}

/**
 * What the site keeps in a cookie jar, read (and first written, with a
 * value) by its own page, which says it in its title.
 */
function siteData(m: M, base: string, uc: number, value = ""): Promise<string> {
  return chrome<string>(m, S.READ_STORE, [
    `${base}/store${value ? `?set=${encodeURIComponent(value)}` : ""}`,
    uc,
  ]);
}

async function read(
  r: Run,
  s: Session,
  jars: number[],
  before?: Snapshot,
): Promise<Snapshot> {
  const { m } = s;
  const surprises = await chrome<Json>(m, S.READ_SURPRISES);
  const windows = await chrome<WindowRead[]>(m, S.READ_WINDOWS);
  const profile = await chrome<Json>(m, S.READ_PROFILE, [
    PRIMARY,
    EXT,
    WIDGET,
    Object.keys(before?.profile.userPrefs ?? {}),
  ]);
  const stores: Json = {};
  for (const uc of [0, ...jars]) {
    stores[`jar ${uc}`] = await siteData(m, r.base, uc);
  }
  return {
    windows,
    profile,
    stores,
    private: await chrome<Json>(m, S.READ_PRIVATE, [EXT, WIDGET]),
    surprises,
  };
}

/** The previous release fills the profile. Returns its cookie jars. */
async function build(r: Run, m: M, d: Json): Promise<number[]> {
  const log: Json = {};
  d.build = log;
  const u = (names: string[]) => names.map((n) => `${r.base}/${n}`);
  // The first space is the profile's own; two from the "+" card.
  await chrome(m, S.BUILD_TABS, [
    u(["pin-mail", "bread", "soup", "lisbon", "oslo", "kyoto"]),
    0,
  ]);
  await chrome(m, S.BUILD_TABS, [
    u(["pin-music", "radio", "asleep-1", "asleep-2", "left", "right", "front"]),
    0,
  ]);
  log.arrange = await chrome(m, S.BUILD_ARRANGE);
  log.work = await chrome(m, S.BUILD_SPACE, ["Atelier", true, "code", "sage"]);
  const ucOf = async (name: string) =>
    await chrome<number>(
      m,
      `const store = JSON.parse(Services.prefs.getStringPref("hune.workspaces.v4.store"));
       return new Map(store.data).get(store.order.find((id) => new Map(store.data).get(id).name === arguments[0]))?.userContextId ?? -1;`,
      [name],
    );
  const jar = await ucOf("Atelier");
  log.jar = jar;
  await chrome(m, S.BUILD_TABS, [u(["ledger", "planning"]), jar]);
  log.shared = await chrome(m, S.BUILD_SPACE, [
    "Voyages",
    false,
    "plane",
    "rose",
    true,
  ]);
  await chrome(m, S.BUILD_TABS, [u(["trains", "maps"]), 0]);
  // Before the second window: a window already open keeps its own list of the
  // mods turned off, and writes it over the choice when it closes.
  log.settings = await chrome(m, S.BUILD_SETTINGS, [
    S.SETTINGS,
    "context_selectAllTabs",
    "context-savepage",
  ]);
  log.window = await chrome(m, S.BUILD_WINDOW, [
    u(["second-1", "second-2"]),
  ]);
  const dir = path.join(r.profile, "..", "downloads");
  Deno.mkdirSync(dir, { recursive: true });
  log.data = await chrome(m, S.BUILD_DATA, [r.base, dir, [jar], ""]);
  log.extension = await chrome(m, S.BUILD_EXTENSION, [
    xpi(path.join(r.profile, "..")),
    EXT,
    WIDGET,
  ]);
  log.allow = await chrome(m, S.ALLOW_PRIVATE, [EXT_NAME]);
  Deno.writeTextFileSync(
    path.join(r.profile, "hune-newtab-background"),
    "invented image",
  );
  for (const uc of [0, jar]) {
    await siteData(m, r.base, uc, `draft of jar ${uc}`);
  }
  log.layout = await chrome(m, S.BUILD_LAYOUT, [{ urlbar: "sidebar" }]);
  await chrome(m, S.GO_SPACE, ["Atelier"]);
  await sleep(1500);
  return [jar];
}

export const STAGES = [
  "made",
  "restarted before the upgrade",
  "first start after the upgrade",
  "second start",
  "third start",
];

/** The folders of this run: profiles, the unpacked release. */
const made: string[] = [];

function tempDir(prefix: string): string {
  const dir = Deno.makeTempDirSync({ prefix });
  made.push(dir);
  return dir;
}

/** Removes them; a file still held by a quitting process gets 10 s. */
async function removeMade(): Promise<void> {
  for (const dir of made.splice(0)) {
    for (let i = 0;; i++) {
      try {
        Deno.removeSync(dir, { recursive: true });
        break;
      } catch (e) {
        if (i === 10) {
          console.warn(`[upgrade] left behind: ${dir} (${e})`);
          break;
        }
        await sleep(1000);
      }
    }
  }
}

function newRun(old: string, bin: string, base: string): Run {
  const root = tempDir("hune-qa-upgrade-");
  const profile = path.join(root, "profile");
  Deno.mkdirSync(profile);
  return { old, bin, base, profile };
}

function report(f: Finding[], stage: string, list: Loss[]): void {
  for (const l of list) {
    f.push(finding(
      "upgrade",
      `${stage}: ${l.item}`,
      JSON.stringify(l.changed ?? { lost: l.lost }),
      "blocks daily use",
    ));
  }
}

export async function upgradeFull(
  old: string,
  bin: string,
  d: Json,
  f: Finding[],
): Promise<void> {
  const server = pages();
  const r = newRun(old, bin, `http://127.0.0.1:${server.addr.port}`);
  const reads: Snapshot[] = [];
  d.reads = reads;
  try {
    let jars: number[] = [];
    for (const [i, stage] of STAGES.entries()) {
      const s = await startOn(r, i < 2 ? old : bin, i === 0);
      try {
        if (i === 0) jars = await build(r, s.m, d);
        reads.push(await read(r, s, jars, reads[i - 1]));
        if (i === 1 || i === 2) {
          Deno.writeFileSync(
            path.join(
              OUT,
              "shots",
              `upgrade-${i === 1 ? "before" : "after"}.png`,
            ),
            await s.m.takeScreenshot({ full: false }),
          );
        }
      } finally {
        await quit(s);
      }
      console.log(`[upgrade] ${stage}: read`);
      if (i === 0) {
        // A value equal to the default would prove nothing.
        const kept = reads[0].profile.userPrefs as Json;
        report(
          f,
          "harness: a setting is not away from its default",
          Object.keys(S.SETTINGS).filter((n) => !(n in kept))
            .map((n) => ({ item: n })),
        );
      }
      if (i === 1) d.ownLosses = losses(reads[0], reads[1]);
      if (i > 1) {
        report(f, stage, [
          ...losses(reads[i - 1], reads[i]),
          ...surprises(reads[i - 1], reads[i]),
        ]);
      }
    }
    d.changedDefaults = changedDefaults(reads[1], reads[2]);
  } finally {
    await server.shutdown();
  }
}

export async function upgradePrimary(
  old: string,
  bin: string,
  d: Json,
  f: Finding[],
): Promise<void> {
  const server = pages();
  const r = newRun(old, bin, `http://127.0.0.1:${server.addr.port}`);
  const reads: Json[] = [];
  d.primary = reads;
  try {
    for (let i = 0; i < 3; i++) {
      const s = await startOn(r, i === 0 ? old : bin, i === 0);
      try {
        if (i === 0) {
          const dir = path.join(r.profile, "..", "downloads");
          Deno.mkdirSync(dir, { recursive: true });
          await chrome(s.m, S.BUILD_DATA, [r.base, dir, [], PRIMARY]);
        }
        const p = await chrome<Json>(s.m, S.READ_PROFILE, [
          PRIMARY,
          EXT,
          WIDGET,
        ]);
        reads.push({ primary: p.primary, logins: p.logins });
      } finally {
        await quit(s);
      }
      const now = reads[i];
      const want = {
        set: true,
        locked: i > 0,
        wrong: false,
        right: true,
        open: true,
      };
      if (!same(now.primary, want) || (now.logins as unknown[]).length !== 4) {
        f.push(finding(
          "upgrade",
          `primary password, start ${
            i + 1
          }: asked, refused when wrong, opens the passwords`,
          JSON.stringify(now),
          "blocks daily use",
        ));
      }
      if (i > 0) {
        report(
          f,
          `primary password, start ${i + 1}`,
          lostEntries("logins", reads[0].logins as [], now.logins as []),
        );
      }
    }
  } finally {
    await server.shutdown();
  }
}

/** Each layout a user can pick, one profile each. */
export const LAYOUTS: Record<string, Json> = {
  "compact, sidebar hidden": { compact: "left" },
  "compact, sidebar floats": { compact: "left", float: true },
  "compact, sidebar and top bar hidden": { compact: "full" },
  "compact, top bar hidden": { compact: "top" },
  "address in the side panel": { urlbar: "sidebar" },
  "icons only": { icons: true },
  "icons only, address in the side panel": { icons: true, urlbar: "sidebar" },
  "sidebar on the right": { right: true },
};

export async function upgradeLayouts(
  old: string,
  bin: string,
  d: Json,
  f: Finding[],
): Promise<void> {
  const server = pages();
  const all: Json = {};
  d.layouts = all;
  try {
    for (const [name, want] of Object.entries(LAYOUTS)) {
      const r = newRun(old, bin, `http://127.0.0.1:${server.addr.port}`);
      const reads: WindowRead[][] = [];
      for (let i = 0; i < 2; i++) {
        const s = await startOn(r, i === 0 ? old : bin, i === 0);
        try {
          if (i === 0) {
            await chrome(s.m, S.BUILD_TABS, [[`${r.base}/one`], 0]);
            await chrome(s.m, S.BUILD_LAYOUT, [want]);
          }
          reads.push(await chrome<WindowRead[]>(s.m, S.READ_WINDOWS));
        } finally {
          await quit(s);
        }
        if (i > 0) {
          report(
            f,
            name,
            windowLosses(reads[i - 1], reads[i]),
          );
        }
      }
      all[name] = reads.map((w) => w[0]?.layout);
    }
  } finally {
    await server.shutdown();
  }
}

const LATEST = "https://github.com/hune-browser/hune/releases/latest/download";

let previous: Promise<{ version: string; dir: string }> | undefined;

/**
 * The previous release's folder: `--old`, or the latest published release,
 * downloaded once per run and removed when it ends.
 */
async function previousRelease(d: Json): Promise<string> {
  const given = arg("--old", "");
  if (given) return path.resolve(given);
  const { version, dir } = await (previous ??= download());
  d.previous = version;
  return dir;
}

/** The latest release, its zip checked against the manifest Hune signed. */
async function download(): Promise<{ version: string; dir: string }> {
  const get = async (name: string) => {
    const res = await fetch(`${LATEST}/${name}`);
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  };
  const release = JSON.parse(
    new TextDecoder().decode(await get("hune-release.json")),
  ) as SignedRelease;
  const key = Deno.readTextFileSync(
    new URL("./release-public-key.txt", import.meta.url),
  ).trim();
  if (!await verify(release, decodeBase64(key))) {
    throw new Error("the latest release's manifest is not signed by Hune");
  }
  const zip = release.files.find((x) => x.name.endsWith("-portable.zip"));
  if (!zip) throw new Error("no -portable.zip in the latest release");
  const data = await get(zip.name);
  const sha256 = encodeHex(await crypto.subtle.digest("SHA-256", data));
  if (sha256 !== zip.sha256) throw new Error(`${zip.name}: wrong SHA-256`);
  const dir = Deno.makeTempDirSync({ prefix: "hune-qa-previous-" });
  addEventListener("unload", () => {
    try {
      Deno.removeSync(dir, { recursive: true });
    } catch { /* no longer needed, and the run is over */ }
  });
  const file = path.join(dir, zip.name);
  Deno.writeFileSync(file, data);
  const tar = path.join(
    Deno.env.get("SystemRoot") ?? "C:\\Windows",
    "System32",
    "tar.exe",
  );
  const out = await new Deno.Command(tar, { args: ["-xf", file, "-C", dir] })
    .output();
  if (!out.success) throw new Error(`${zip.name} did not unpack`);
  Deno.removeSync(file);
  return { version: release.version, dir: path.join(dir, "Hune") };
}

export async function checkUpgrade(
  bin: string,
  d: Json,
  f: Finding[],
): Promise<string | void> {
  if (!IS_WINDOWS) return "Windows only (the published release is)";
  try {
    await upgradeFull(await previousRelease(d), bin, d, f);
  } finally {
    await removeMade();
  }
}

export async function checkUpgradeVariants(
  bin: string,
  d: Json,
  f: Finding[],
): Promise<string | void> {
  if (!IS_WINDOWS) return "Windows only (the published release is)";
  try {
    const old = await previousRelease(d);
    await upgradePrimary(old, bin, d, f);
    await upgradeLayouts(old, bin, d, f);
  } finally {
    await removeMade();
  }
}
