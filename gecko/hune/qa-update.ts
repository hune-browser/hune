// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: checks `update-popup` and `update-check-button`
// (docs/auto-update.md).
//
// The real update path, end to end, on a scratch copy of the Hune under
// test, against a local update server (never dl.hunebrowser.app) with a
// throwaway Ed25519 key made in memory:
//
// - the copy is made "old" (1.0.0-qa.1) and given the test key, by
//   rewriting hune/modules/HuneBuild.mjs inside its omni.ja; a "new" tree
//   (1.0.0-qa.2) shares every file with it (hard links) except omni.ja (the
//   new version), HUNE-BUILD.txt, browser/buildid2, one added file and one
//   removed file. `release.ts files` writes the server's tree from it and
//   `release.ts sign` signs the manifest, with notes in English and French;
// - a manifest whose notes were changed after signing is refused at the
//   start: no card, nothing fetched past the manifest;
// - a changed file served with other bytes: the card shows, then turns into
//   "Update stopped" with its calm line, "Close" and "Try again", nothing
//   staged; screenshots day and night; Close hides it;
// - the good release: the card shows the progress (the server is throttled
//   so the download lasts a few seconds; no "Later" then, screenshots day
//   and night), then "ready" with "Later" and "Restart to update", small, at
//   the bottom right, no release notes in it; only the changed files are fetched
//   (requests and bytes counted, never the zip); screenshots day and night,
//   English and French; the settings row says the same;
// - "Restart to update" clicked in the card: Hune quits, the install script
//   swaps the changed files, the new Hune starts, reports version qa.2 and
//   "update installed", and leaves nothing behind;
// - that new Hune opens about:whatsnew once with the signed notes (#182),
//   as a list of typed rows with three links and no button, and keeps them.
//
// Windows only (the install script is a cmd script).

import * as path from "@std/path";
import { existsSync } from "@std/fs";
import { encodeBase64 } from "@std/encoding/base64";
import { MarionetteClient } from "../tools/src/browser_connector.ts";
import {
  describe,
  gzip,
  type ReleaseBody,
  releaseLinks,
  sign,
  writeFileSet,
} from "./release.ts";
import { formatSize } from "./chrome/modules/HuneUpdateCard.mjs";
import {
  type Finding,
  finding,
  IS_WINDOWS,
  openTab,
  OUT,
  poll,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";

const OLD = "1.0.0-qa.1";
const NEW = "1.0.0-qa.2";
const NOTES = {
  en: ["Folders keep their colour", "Faster start on large profiles"],
  fr: [
    "Les dossiers gardent leur couleur",
    "Démarrage plus rapide sur les gros profils",
  ],
};
// What the release page shows (typed lines and the three signed links).
const CHANGES = {
  links: releaseLinks("hune-browser/hune", NEW, "v1.0.0", "1234567890"),
  lines: {
    en: [
      {
        type: "added",
        text:
          "Folders keep their colour. Before, every folder took the colour of its space.",
        issue: 12,
      },
      {
        type: "fixed",
        text:
          "Faster start on large profiles. Before, a profile with thousands of bookmarks waited several seconds.",
      },
    ],
    fr: [
      {
        type: "added",
        text:
          "Les dossiers gardent leur couleur. Avant, chaque dossier prenait la couleur de son espace.",
        issue: 12,
      },
      {
        type: "fixed",
        text:
          "Démarrage plus rapide sur les gros profils. Avant, un profil avec des milliers de signets attendait plusieurs secondes.",
      },
    ],
  },
};
const UPDATE =
  'ChromeUtils.importESModule("resource://hune-modules/HuneUpdate.sys.mjs").HuneUpdate';
const BUILD =
  'ChromeUtils.importESModule("resource://hune-modules/HuneBuild.mjs")';
const WHERE = "hune/chrome/modules/HuneUpdate.sys.mjs";

interface Card {
  kind: string;
  title: string;
  text: string;
  hasNotes: boolean;
  closeMark: boolean;
  amount: string;
  value: string;
  buttons: string[];
  rect: { x: number; y: number; w: number; h: number };
  view: { w: number; h: number };
  ring: string;
  bg: string;
}

const CARD = `
  const c = document.getElementById("hune-update-card");
  if (!c) return null;
  const r = c.getBoundingClientRect();
  const q = (s) => c.querySelector(s);
  const shown = (e) => e && !e.closest("[hidden]");
  const cs = getComputedStyle(c);
  return {
    kind: c.getAttribute("kind"),
    title: q(".hune-update-title").textContent,
    text: shown(q(".hune-update-text")) ? q(".hune-update-text").textContent : "",
    hasNotes: !!c.querySelector(".hune-update-notes, .hune-update-mark"),
    closeMark: shown(q(".hune-update-x")),
    amount: shown(q(".hune-update-progress")) ? q(".hune-update-amount").textContent : "",
    value: shown(q(".hune-update-progress")) ? q(".hune-update-bar").getAttribute("aria-valuenow") : "",
    buttons: [...c.querySelectorAll(".hune-update-actions button")].map(b => b.className + ":" + b.textContent),
    rect: { x: r.x, y: r.y, w: r.width, h: r.height },
    view: { w: innerWidth, h: innerHeight },
    ring: cs.boxShadow,
    bg: cs.backgroundColor,
  };
`;

function run(
  cmd: string,
  args: string[],
  ok: (code: number) => boolean = (code) => code === 0,
) {
  const out = new Deno.Command(cmd, { args, stdout: "piped", stderr: "piped" })
    .outputSync();
  if (!ok(out.code)) {
    throw new Error(
      `${cmd} ${args.join(" ")}: ${out.code} ${
        new TextDecoder().decode(out.stderr).slice(0, 400)
      }`,
    );
  }
}

const TAR = path.join(
  Deno.env.get("SystemRoot") ?? "C:\\Windows",
  "System32",
  "tar.exe",
);

/** The copy's version and release key, where Hune reads them. */
export function setBuild(root: string, version: string, key: string): void {
  const edit = (file: string) => {
    const text = Deno.readTextFileSync(file);
    const next = text
      .replace(
        // Minified in the package (minify.ts) or not.
        /export const VERSION\s*=\s*"[^"]*";/,
        `export const VERSION = "${version}";`,
      )
      .replace(
        /export const PUBLIC_KEY\s*=\s*"[^"]*";/,
        `export const PUBLIC_KEY = "${key}";`,
      );
    if (!next.includes(version) || !next.includes(key)) {
      throw new Error(`HuneBuild.mjs not understood: ${text.slice(0, 200)}`);
    }
    Deno.writeTextFileSync(file, next);
  };
  const loose = path.join(root, "hune", "modules", "HuneBuild.mjs");
  if (existsSync(loose)) return edit(loose);
  // Packed (omni.ts): unpack omni.ja, edit, pack again the way omni.ts does.
  const omni = path.join(root, "omni.ja");
  const tmp = Deno.makeTempDirSync({ prefix: "hune-qa-omni-" });
  try {
    run(TAR, ["-x", "-f", omni, "-C", tmp]);
    edit(path.join(tmp, "hune", "modules", "HuneBuild.mjs"));
    const names = [...Deno.readDirSync(tmp)].map((e) => e.name).sort();
    Deno.removeSync(omni);
    run(TAR, [
      "--format",
      "zip",
      "--options",
      "zip:compression=store",
      "-c",
      "-f",
      omni,
      "-C",
      tmp,
      ...names,
    ]);
  } finally {
    Deno.removeSync(tmp, { recursive: true });
  }
}

/** `dst` holds `src`'s files as hard links (same volume): no copy. */
function linkTree(src: string, dst: string): void {
  Deno.mkdirSync(dst, { recursive: true });
  for (const e of Deno.readDirSync(src)) {
    const a = path.join(src, e.name);
    const b = path.join(dst, e.name);
    if (e.isDirectory) {
      // An empty folder has no place in a list of files (release.ts).
      if ([...Deno.readDirSync(a)].length) linkTree(a, b);
    } else if (e.isFile) Deno.linkSync(a, b);
  }
}

/** A fresh file in place of a hard link (the old copy keeps its bytes). */
function replace(file: string, data: Uint8Array | string): void {
  if (existsSync(file)) Deno.removeSync(file);
  if (typeof data === "string") Deno.writeTextFileSync(file, data);
  else Deno.writeFileSync(file, data);
}

function marionettePort(profile: string): number {
  const text = Deno.readTextFileSync(path.join(profile, "user.js"));
  return Number(/"marionette\.port",\s*(\d+)/.exec(text)?.[1] ?? 0);
}

async function portOpen(port: number): Promise<boolean> {
  try {
    (await Deno.connect({ hostname: "127.0.0.1", port })).close();
    return true;
  } catch {
    return false;
  }
}

function killUnder(dir: string): void {
  new Deno.Command("powershell", {
    args: [
      "-NoProfile",
      "-Command",
      `Get-Process hune -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '${
        dir.replaceAll("'", "''")
      }*' } | Stop-Process -Force`,
    ],
    stdout: "null",
    stderr: "null",
  }).outputSync();
}

/**
 * `update-check-button`: Settings > General > "Check" says it is checking,
 * then what it found. With no server to reach, nothing changed on screen and
 * the button looked dead; with automatic updates off it asked nothing.
 */
export async function checkUpdateCheckButton(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<string | void> {
  if (!IS_WINDOWS) return "Windows only (the updater checks on Windows only)";
  for (const automatic of [true, false]) {
    await clickCheck(bin, automatic, d, f);
  }
}

async function clickCheck(
  bin: string,
  automatic: boolean,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, {
    prefs: {
      "intl.locale.requested": "en-US",
      // No welcome tab opening by itself next to the settings page.
      "browser.aboutwelcome.enabled": false,
      "hune.onboarding.done": true,
      // Nothing listens there: unreachable at once, never the real server.
      "hune.update.baseUrl": "https://127.0.0.1:1/",
      "hune.update.enabled": automatic,
    },
  });
  try {
    await openTab(s.m, "about:settings#general");
    const found = await poll(
      () =>
        s.m.executeScript(`
          const b = [...document.querySelectorAll("button")]
            .find((e) => e.textContent.trim() === "Check");
          if (!b) return false;
          const row = b.closest(".row");
          window.__said = [];
          new MutationObserver(() => window.__said.push(row.textContent))
            .observe(row, { subtree: true, childList: true, characterData: true });
          b.click();
          return true;`),
      Boolean,
      20,
    );
    const said = await poll(
      () => s.m.executeScript("return window.__said ?? [];"),
      (v: string[]) =>
        v.some((t) => t.includes("Checking")) &&
        v.at(-1)!.includes("did not work"),
      10,
    ) as string[];
    const key = automatic ? "automaticOn" : "automaticOff";
    d[key] = said;
    if (!found) {
      d[`${key} page`] = await s.m.executeScript(`
        return [location.href, document.readyState, document.documentElement.lang,
          [...document.querySelectorAll("button")].map((b) => b.textContent.trim())];`)
        .catch((e: Error) => String(e));
    }
    if (
      !found || !said.some((t) => t.includes("Checking")) ||
      !said.at(-1)?.includes("did not work")
    ) {
      f.push(
        finding(
          "update-check-button",
          `Settings > Check for updates gives no answer (automatic updates ${
            automatic ? "on" : "off"
          })`,
          JSON.stringify(said),
          "visible bug",
          "hune/chrome/pages/settings.js",
        ),
      );
    }
  } finally {
    await quit(s);
  }
}

export async function checkUpdatePopup(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<string | void> {
  if (!IS_WINDOWS) return "Windows only (the install script is a cmd script)";
  const bad = (
    what: string,
    error: unknown,
    severity: Finding["severity"] = "blocks daily use",
  ) => f.push(finding("update-popup", what, String(error), severity, WHERE));
  const shots = path.join(OUT, "shots");
  Deno.mkdirSync(shots, { recursive: true });
  const work = Deno.makeTempDirSync({ prefix: "hune-qa-update-" });
  const oldDir = path.join(work, "Hune");
  const newDir = path.join(work, "new");
  const tree = path.join(work, "tree");

  // --- the two builds and the server's tree --------------------------------
  const t0 = Date.now();
  run(
    "robocopy",
    [bin, oldDir, "/E", "/MT:8", "/NFL", "/NDL", "/NJH", "/NJS", "/NP"],
    (c) => c < 8,
  );
  const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, [
    "sign",
    "verify",
  ]) as CryptoKeyPair;
  const pkcs8 = new Uint8Array(
    await crypto.subtle.exportKey("pkcs8", pair.privateKey),
  );
  const key = encodeBase64(
    new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)),
  );
  setBuild(oldDir, OLD, key);
  Deno.writeTextFileSync(path.join(oldDir, "hune-qa-removed.txt"), "old\n");
  linkTree(oldDir, newDir);
  for (const e of Deno.readDirSync(newDir)) {
    // Not in a release (the installer writes them); kept on disk.
    if (/^unins\d{3}\./i.test(e.name) || e.name === "hune-qa-removed.txt") {
      Deno.removeSync(path.join(newDir, e.name));
    }
  }
  // omni.ja: a fresh copy, then the new version in it.
  replace(
    path.join(newDir, "omni.ja"),
    Deno.readFileSync(path.join(oldDir, "omni.ja")),
  );
  setBuild(newDir, NEW, key);
  const buildTxt = path.join(newDir, "HUNE-BUILD.txt");
  replace(
    buildTxt,
    `Hune ${NEW} (update QA)\n${
      existsSync(buildTxt)
        ? Deno.readTextFileSync(buildTxt).split("\n").slice(1).join("\n")
        : ""
    }`,
  );
  const buildid = path.join(newDir, "browser", "buildid2");
  if (existsSync(buildid)) replace(buildid, `hune-qa-${Date.now()}\n`);
  replace(path.join(newDir, "hune-qa-added.txt"), `added by ${NEW}\n`);
  const { index, list } = await writeFileSet(NEW, newDir, tree);
  const changedPaths = [
    "omni.ja",
    "HUNE-BUILD.txt",
    "hune-qa-added.txt",
    ...(existsSync(buildid) ? ["browser/buildid2"] : []),
  ];
  const changed = list.files.filter((x) => changedPaths.includes(x.path));
  const allCompressed = list.files.reduce((n, x) => n + x.compressed, 0);
  const allSize = list.files.reduce((n, x) => n + x.size, 0);
  // Never served: the check fails if Hune asks for it (it must not).
  const zip = {
    name: `Hune-${NEW}-windows-x86_64-portable.zip`,
    size: allSize,
    sha256: "0".repeat(64),
  };
  const releaseBody: ReleaseBody = {
    product: "hune",
    version: NEW,
    date: new Date().toISOString(),
    seq: Date.now(),
    files: [zip, await describe(index)],
    notes: NOTES,
    changes: CHANGES,
  };
  const good = JSON.stringify(await sign(releaseBody, pkcs8));
  const tampered = JSON.stringify({
    ...JSON.parse(good),
    notes: { en: ["Something the release never said"] },
  });
  const added = changed.find((x) => x.path === "hune-qa-added.txt")!;
  d.setup = {
    seconds: (Date.now() - t0) / 1000,
    files: list.files.length,
    allCompressed,
    changed: changed.map((x) => ({
      path: x.path,
      size: x.size,
      compressed: x.compressed,
    })),
  };

  // --- the local update server -------------------------------------------
  let mode: "tampered" | "bad-file" | "good" = "tampered";
  let log: Array<{ path: string; bytes: number; status: number }> = [];
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen: () => {} },
    (req) => {
      const rel = decodeURIComponent(new URL(req.url).pathname).replace(
        /^\/+/,
        "",
      );
      const entry = { path: rel, bytes: 0, status: 200 };
      log.push(entry);
      if (rel === "hune-release.json") {
        const text = mode === "tampered" ? tampered : good;
        entry.bytes = text.length;
        return new Response(text);
      }
      if (mode === "bad-file" && rel === `files/${added.sha256}.gz`) {
        return gzip(new TextEncoder().encode("tampered on the way\n")).then(
          (b) => {
            entry.bytes = b.length;
            return new Response(new Uint8Array(b));
          },
        );
      }
      if (!/^[\w.-]+(\/[\w.-]+)?$/.test(rel) || rel.includes("..")) {
        entry.status = 404;
        return new Response("not found", { status: 404 });
      }
      const file = path.join(tree, ...rel.split("/"));
      let data: Uint8Array;
      try {
        data = Deno.readFileSync(file);
      } catch {
        entry.status = 404;
        return new Response("not found", { status: 404 });
      }
      // Throttled (about 5 MB/s) so the progress can be seen and shot.
      const body = new ReadableStream<Uint8Array>({
        async start(controller) {
          for (let i = 0; i < data.length; i += 256 * 1024) {
            const chunk = data.subarray(i, i + 256 * 1024);
            controller.enqueue(chunk);
            entry.bytes += chunk.length;
            if (rel.startsWith("files/")) await sleep(50);
          }
          controller.close();
        },
      });
      return new Response(body, {
        headers: { "content-length": String(data.length) },
      });
    },
  );
  const base = `http://127.0.0.1:${server.addr.port}/`;

  let s: Session | null = null;
  try {
    s = await start(oldDir, {
      prefs: {
        "browser.aboutwelcome.enabled": false,
        "hune.onboarding.done": true,
        "hune.onboarding.shown": true,
        "hune.update.baseUrl": base,
        // The failed-download steps below expect the download at once; the
        // ask-first step turns this off (the default).
        "hune.update.auto": true,
        "hune.theme.mode": "day",
        "intl.locale.requested": "en-US",
      },
      // Inherited by the install script and the Hune it starts again.
      env: { MOZ_MARIONETTE: "1" },
    });
    const m = s.m;
    const exec = <T>(script: string, args: unknown[] = []) =>
      m.executeScript(script, args) as Promise<T>;
    const state = () =>
      exec<Record<string, unknown>>(`return ${UPDATE}.state;`);
    const card = () => exec<Card | null>(CARD);
    const shoot = async (name: string) => {
      await Deno.writeFile(
        path.join(shots, `${name}.png`),
        await m.takeScreenshot({ full: false }),
      ).catch(() => {});
    };
    d.from = await exec(`return ${BUILD}.VERSION;`);
    if (d.from !== OLD) bad("the scratch copy is not the old build", d.from);

    // 1. A manifest changed after signing: refused, nothing shown.
    const s1 = await poll(
      state,
      (v) => v?.status === "failed" || v?.status === "ready",
      90,
    );
    const c1 = await card();
    d.tampered = {
      status: s1?.status,
      card: c1,
      requests: log.map((x) => x.path),
    };
    if (s1?.status !== "failed") {
      bad("a manifest changed after signing was not refused", s1?.status);
    }
    if (c1) {
      bad("a refused manifest showed the update card", c1.title, "visible bug");
    }
    if (log.some((x) => x.path !== "hune-release.json")) {
      bad("a refused manifest still led to downloads", log.map((x) => x.path));
    }
    const lines = await exec<string[]>(
      `return [...Services.console.getMessageArray().map(e => e.message || e.errorMessage || ""), ...Cc["@mozilla.org/consoleAPI-storage;1"].getService(Ci.nsIConsoleAPIStorage).getEvents().map(e => (e.arguments || []).map(String).join(" "))].filter(m => m.includes("[hune-update]"));`,
    );
    d.consoleTampered = lines;
    if (!lines.some((l) => l.includes("signature"))) {
      bad("no console line says the signature was refused", lines, "cosmetic");
    }

    // 2. A changed file served with other bytes: refused, told quietly.
    mode = "bad-file";
    log = [];
    await exec(`${UPDATE}.check(); return true;`);
    const seen2 = await poll(card, (c) => !!c, 60);
    const s2 = await poll(
      state,
      (v) => v?.status === "failed" || v?.status === "ready",
      120,
    );
    const c2 = await card();
    const profileUpdate = path.join(s.profile, "hune-update");
    const staged = existsSync(path.join(profileUpdate, "files"))
      ? [...Deno.readDirSync(path.join(profileUpdate, "files"))].map((e) =>
        e.name
      )
      : [];
    d.badFile = { first: seen2?.kind, status: s2?.status, card: c2, staged };
    if (s2?.status !== "failed") {
      bad(
        "a file that does not match the signed list was accepted",
        s2?.status,
      );
    }
    if (!seen2) {
      bad("no update card while the update downloaded", "none", "visible bug");
    }
    if (c2?.kind !== "failed") {
      bad(
        'the card did not turn into "Update stopped"',
        c2?.kind,
        "visible bug",
      );
    }
    if (staged.length) bad("a refused update left files staged", staged);
    if (c2) {
      await shoot("update-failed-day-en");
      await exec(
        `Services.prefs.setStringPref("hune.theme.mode", "night"); return true;`,
      );
      await sleep(600);
      await shoot("update-failed-night-en");
      await exec(
        `Services.prefs.setStringPref("hune.theme.mode", "day"); return true;`,
      );
      await sleep(300);
      if (
        c2.text !== "Hune will try again the next time it starts." ||
        c2.buttons.length !== 2 || !c2.buttons[0].includes("later:Close") ||
        !c2.buttons[1].includes("retry:Try again")
      ) {
        bad(
          'the failed card is not "Close" and "Try again" with its calm line',
          JSON.stringify([c2.text, c2.buttons]),
          "visible bug",
        );
      }
      const r2 = c2.rect;
      if (r2.x + r2.w < c2.view.w - 40 || r2.y + r2.h < c2.view.h - 40) {
        bad("the failed card is not at the bottom right", JSON.stringify(r2));
      }
    }
    // Its Close button: gone.
    await exec(
      `document.querySelector("#hune-update-card .hune-update-later")?.click(); return true;`,
    );
    await sleep(400);
    if (await card()) {
      bad("Close did not hide the card", "still shown", "visible bug");
    }

    // 3. The good release. First it asks: nothing but the manifest is
    // fetched until the user says yes (#132); then progress, then ready.
    mode = "good";
    log = [];
    await exec(
      `Services.prefs.setBoolPref("hune.update.auto", false); ${UPDATE}.check(); return true;`,
    );
    const sOffer = await poll(
      state,
      (v) => v?.status === "offered" || v?.status === "failed",
      60,
    );
    await sleep(3000);
    const cOffer = await card();
    d.offered = { status: sOffer?.status, card: cOffer, requests: log.length };
    if (sOffer?.status !== "offered") {
      bad("a newer release was not offered before downloading", sOffer?.status);
      return;
    }
    if (log.some((x) => x.path !== "hune-release.json")) {
      bad(
        "something was downloaded before the user said yes",
        log.map((x) => x.path),
      );
    }
    if (
      cOffer?.kind !== "offered" ||
      !cOffer.buttons.some((b) => b.includes("hune-update-accept"))
    ) {
      bad(
        'the card does not offer "Download and update"',
        JSON.stringify(cOffer),
        "visible bug",
      );
    }
    if (cOffer) await shoot("update-offered-day-en");
    await exec(
      `document.querySelector("#hune-update-card .hune-update-accept")?.click(); return true;`,
    );
    const progress: Array<{ value: string; amount: string }> = [];
    let shotDownloading = false;
    const end = Date.now() + 240_000;
    let s3: Record<string, unknown> | undefined;
    while (Date.now() < end) {
      const c = await card().catch(() => null);
      if (c?.kind === "downloading") {
        progress.push({ value: c.value, amount: c.amount });
        const v = Number(c.value);
        if (!shotDownloading && c.amount && v > 5 && v < 90) {
          shotDownloading = true;
          await shoot("update-downloading-day-en");
          if (c.buttons.length) {
            bad(
              "the downloading card still has buttons (no Later: accepted)",
              c.buttons.join(" | "),
              "visible bug",
            );
          }
          if (!c.closeMark || c.hasNotes) {
            bad(
              "the downloading card has no close mark, or shows notes",
              JSON.stringify([c.closeMark, c.hasNotes]),
              "visible bug",
            );
          }
          await exec(
            `Services.prefs.setStringPref("hune.theme.mode", "night"); return true;`,
          );
          await sleep(500);
          await shoot("update-downloading-night-en");
          await exec(
            `Services.prefs.setStringPref("hune.theme.mode", "day"); return true;`,
          );
        }
      }
      s3 = await state().catch(() => undefined);
      if (s3?.status === "ready" || s3?.status === "failed") break;
      await sleep(250);
    }
    d.progress = progress.filter((p, i, a) =>
      i === 0 || p.value !== a[i - 1].value
    ).slice(0, 60);
    d.ready = s3;
    const values = progress.filter((p) => p.amount).map((p) => Number(p.value));
    if (s3?.status !== "ready") {
      bad("the signed update was not downloaded", JSON.stringify(s3));
      d.console = await exec<string[]>(
        `return [...Services.console.getMessageArray().map(e => e.message || e.errorMessage || ""), ...Cc["@mozilla.org/consoleAPI-storage;1"].getService(Ci.nsIConsoleAPIStorage).getEvents().map(e => (e.arguments || []).map(String).join(" "))].filter(m => m.includes("[hune-update]"));`,
      );
      return;
    }
    if (!values.some((v) => v > 0 && v < 100)) {
      bad(
        "no progress seen while downloading",
        JSON.stringify(progress.slice(-5)),
        "visible bug",
      );
    }
    if (values.some((v, i) => i && v < values[i - 1])) {
      bad("the progress went backwards", values.join(","), "visible bug");
    }
    if (!shotDownloading) {
      bad(
        "no screenshot of the progress (too fast?)",
        values.join(","),
        "cosmetic",
      );
    }

    // Only the changed files, never the zip.
    const fetched = log.filter((x) => x.path.startsWith("files/"));
    const fetchedBytes = fetched.reduce((n, x) => n + x.bytes, 0);
    const expected = new Set(changed.map((x) => `files/${x.sha256}.gz`));
    const expectedBytes = [
      ...new Map(changed.map((x) => [x.sha256, x.compressed])).values(),
    ]
      .reduce((n, x) => n + x, 0);
    d.requests = {
      all: log.map((x) => `${x.path} ${x.bytes}`),
      files: fetched.length,
      fileBytes: fetchedBytes,
      expectedFiles: expected.size,
      expectedBytes,
      allCompressed,
      share: +(fetchedBytes / allCompressed).toFixed(4),
    };
    if (log.some((x) => x.path.endsWith("-portable.zip"))) {
      bad("the full zip was asked for", log.map((x) => x.path));
    }
    if (
      fetched.length !== expected.size ||
      fetched.some((x) => !expected.has(x.path))
    ) {
      bad(
        "other files than the changed ones were downloaded",
        fetched.map((x) => x.path),
      );
    }
    if (fetchedBytes !== expectedBytes) {
      bad(
        "downloaded bytes differ from the changed files' compressed size",
        `${fetchedBytes} != ${expectedBytes}`,
      );
    }
    // The card counts what comes over the network, not the unpacked size.
    const shownTotal = progress.filter((p) => p.amount).at(-1)?.amount ?? "";
    if (!shownTotal.endsWith(` ${formatSize(expectedBytes, "en-US")}`)) {
      bad(
        "the card's total is not the download's size",
        `${shownTotal} vs ${formatSize(expectedBytes, "en-US")}`,
        "cosmetic",
      );
    }
    const changes = existsSync(path.join(profileUpdate, "files", "changes.txt"))
      ? Deno.readTextFileSync(path.join(profileUpdate, "files", "changes.txt"))
      : "";
    d.changes = changes;
    for (const p of changedPaths) {
      if (
        !changes.includes(` ${p}`) &&
        !changes.includes(` ${p.replaceAll("/", "\\")}`)
      ) {
        bad(`changes.txt does not put ${p}`, changes);
      }
    }
    if (!/^del - - hune-qa-removed\.txt$/m.test(changes)) {
      bad(
        "changes.txt does not remove a file the release no longer has",
        changes,
      );
    }

    // The ready card, day and night, English and French.
    const looks: Record<string, Card | null> = {};
    for (
      const [tag, theme, lang] of [
        ["day-en", "day", "en-US"],
        ["night-en", "night", "en-US"],
        ["night-fr", "night", "fr"],
        ["day-fr", "day", "fr"],
      ]
    ) {
      await exec(
        `Services.prefs.setStringPref("hune.theme.mode", arguments[0]);
         Services.locale.requestedLocales = [arguments[1]];
         return true;`,
        [theme, lang],
      );
      const want = lang === "fr" ? "est prêt" : "is ready";
      const c = await poll(card, (v) => !!v?.title.includes(want), 15);
      await sleep(600);
      looks[tag] = c;
      await shoot(`update-ready-${tag}`);
      if (!c?.title.includes(want)) {
        bad(
          `${tag}: the ready card is not in its language`,
          c?.title,
          "visible bug",
        );
        continue;
      }
      if (c.hasNotes) {
        bad(
          `${tag}: the card shows a notes list or a logo tile`,
          "present",
          "visible bug",
        );
      }
      if (
        c.buttons.length !== 2 || !c.buttons[0].includes("later") ||
        !c.buttons[1].includes("restart")
      ) {
        bad(
          `${tag}: the buttons are not Later and Restart to update`,
          c.buttons.join(" | "),
          "visible bug",
        );
      }
      const r = c.rect;
      if (
        r.x + r.w > c.view.w - 8 || r.y + r.h > c.view.h - 8 || r.w > 320 ||
        r.w < 240 || r.h > 130 || r.x + r.w < c.view.w - 40 ||
        r.y + r.h < c.view.h - 40
      ) {
        bad(
          `${tag}: the card is not a small card at the bottom right`,
          JSON.stringify(c.rect),
          "visible bug",
        );
      }
    }
    d.looks = looks;
    if (looks["day-en"]?.bg && looks["day-en"]?.bg === looks["night-en"]?.bg) {
      bad(
        "the card has the same background by day and by night",
        looks["day-en"]?.bg,
        "visible bug",
      );
    }
    // The card never takes the focus.
    const focus = await exec<string>(
      `return document.activeElement?.closest?.("#hune-update-card") ? "card" : (document.activeElement?.id || document.activeElement?.localName || "");`,
    );
    d.focus = focus;
    if (focus === "card") {
      bad("the update card took the focus", focus, "visible bug");
    }
    const dot = await exec<boolean>(
      `return document.getElementById("PanelUI-menu-button")?.hasAttribute("hune-update") ?? false;`,
    );
    if (!dot) bad("no dot on the main menu button", dot, "visible bug");

    // The settings row, in English by day.
    await exec(
      `Services.prefs.setStringPref("hune.theme.mode", "day");
       Services.locale.requestedLocales = ["en-US"];
       return true;`,
    );
    await openTab(m, "hune://settings/general");
    const row = await poll(
      () =>
        exec<{ hint: string; button: string } | null>(`
          const b = [...document.querySelectorAll("button.primary")].find(x => !x.hidden && /Restart/.test(x.textContent));
          if (!b) return null;
          b.scrollIntoView({ block: "center" });
          const row = b.closest(".srow") ?? b.parentElement;
          return { hint: row.textContent, button: b.textContent };
        `),
      (v) => !!v,
      20,
    );
    d.settings = row;
    await sleep(500);
    await shoot("update-settings-day-en");
    await m.setContext("chrome");
    if (!row?.hint.includes(NEW)) {
      bad(
        "the settings row does not offer the downloaded update",
        JSON.stringify(row),
        "visible bug",
      );
    }
    await exec(`gBrowser.removeTab(gBrowser.selectedTab); return true;`);

    // 4. Restart to update, from the card.
    const port = marionettePort(s.profile);
    const child = s.child;
    let exited = false;
    const status = child.status.then(() => (exited = true));
    try {
      await exec(
        `document.querySelector("#hune-update-card .hune-update-restart").click(); return true;`,
      );
    } catch { /* the connection closes as Hune quits */ }
    await Promise.race([status, sleep(120_000)]);
    if (!exited) {
      bad("Hune did not quit after Restart to update", "still running");
      return;
    }
    s = null;
    const swapped = await poll(
      () =>
        Promise.resolve({
          line: (() => {
            try {
              return Deno.readTextFileSync(path.join(oldDir, "HUNE-BUILD.txt"))
                .split("\n")[0].trim();
            } catch {
              return "";
            }
          })(),
          added: existsSync(path.join(oldDir, "hune-qa-added.txt")),
          removed: !existsSync(path.join(oldDir, "hune-qa-removed.txt")),
          unins: [...Deno.readDirSync(oldDir)].filter((e) =>
            /^unins\d{3}\./i.test(e.name)
          ).length,
          leftovers: ["Hune.old", "Hune.update"].filter((x) =>
            existsSync(path.join(work, x))
          ),
        }),
      (v) =>
        v.line.startsWith(`Hune ${NEW} `) && v.added && v.removed &&
        !v.leftovers.length,
      180,
    );
    d.swapped = swapped;
    if (
      !swapped.line.startsWith(`Hune ${NEW} `) || !swapped.added ||
      !swapped.removed
    ) {
      bad("the install folder was not updated", JSON.stringify(swapped));
    }
    if (swapped.leftovers.length) {
      bad("the update left folders behind", swapped.leftovers.join(", "));
    }

    // The restarted Hune: same profile, so the same Marionette port.
    if (await poll(() => portOpen(port), Boolean, 90)) {
      const n = await MarionetteClient.connect(port);
      await n.setContext("chrome");
      d.restartedVersion = await n.executeScript(`return ${BUILD}.VERSION;`);
      const done = await poll(
        () =>
          n.executeScript(
            `return [...Services.console.getMessageArray().map(e => e.message || e.errorMessage || ""), ...Cc["@mozilla.org/consoleAPI-storage;1"].getService(Ci.nsIConsoleAPIStorage).getEvents().map(e => (e.arguments || []).map(String).join(" "))].filter(m => m.includes("[hune-update]"));`,
          ) as Promise<string[]>,
        (l) =>
          l.some((x) => x.includes("update installed")) &&
          l.some((x) => x.includes("up to date")),
        90,
      );
      d.restartedConsole = done;
      d.restartedCard = await n.executeScript(CARD);
      // What's new (#182): the page opens once after the update, shows the
      // signed notes (typed rows, three links) and keeps them.
      const tabs = () =>
        n.executeScript(
          "return gBrowser.tabs.map((t) => t.linkedBrowser.currentURI.spec);",
        ) as Promise<string[]>;
      const wn = await poll(tabs, (l) => l.includes("about:whatsnew"), 60);
      d.whatsNewTabs = wn;
      if (!wn) {
        bad("about:whatsnew did not open after the update", "no tab");
      } else {
        const stored = await n.executeScript(
          'return Services.prefs.getStringPref("hune.update.notes", "");',
        ) as string;
        const seen = await n.executeScript(
          'return Services.prefs.getStringPref("hune.whatsNew.seenVersion", "");',
        );
        if (seen !== NEW) {
          bad("the What's new version is not recorded", String(seen));
        }
        if (wn.filter((u) => u === "about:whatsnew").length !== 1) {
          bad("about:whatsnew opened more than once", wn.join(" "));
        }
        const id = String(
          await n.executeScript(
            "return gBrowser.selectedBrowser.browsingContext?.id ?? '';",
          ),
        );
        const handles: string[] = await n.send("WebDriver:GetWindowHandles");
        await n.send("WebDriver:SwitchToWindow", {
          handle: handles.includes(id) ? id : handles[handles.length - 1],
        });
        await n.setContext("content");
        const page = await poll(
          () =>
            n.executeScript(
              'return { url: location.href, notes: [...document.querySelectorAll(".wn-lines li")].map((l) => l.textContent), types: [...document.querySelectorAll(".wn-type")].map((l) => l.textContent), links: [...document.querySelectorAll("#wn-links a")].map((a) => a.href), title: document.getElementById("wn-title")?.textContent ?? "" };',
            ) as Promise<
              {
                url: string;
                notes: string[];
                types: string[];
                links: string[];
                title: string;
              }
            >,
          (v) => !!v?.title,
          20,
        );
        d.whatsNewPage = page;
        if (
          JSON.stringify(page?.notes) !==
            JSON.stringify([
              "Faster start on large profiles. Before, a profile with thousands of bookmarks waited several seconds.",
              "Folders keep their colour. Before, every folder took the colour of its space. (#12)",
            ]) ||
          JSON.stringify(page?.types) !== JSON.stringify(["Fixed", "Added"]) ||
          JSON.stringify(page?.links) !==
            JSON.stringify([
              CHANGES.links.release,
              CHANGES.links.run,
              CHANGES.links.compare,
            ]) ||
          page?.title !== `v${NEW}`
        ) {
          bad(
            "the What's new page does not show the signed notes",
            JSON.stringify(page),
            "visible bug",
          );
        }
        if (!stored.includes(NEW)) {
          bad(
            "the saved notes were cleared by showing the page",
            stored,
            "visible bug",
          );
        }
        for (const theme of ["day", "night"]) {
          await n.setContext("chrome");
          await n.executeScript(
            'Services.prefs.setStringPref("hune.theme.mode", arguments[0]); return true;',
            [theme],
          );
          await n.setContext("content");
          await sleep(600);
          await Deno.writeFile(
            path.join(shots, `whatsnew-${theme}-en.png`),
            await n.takeScreenshot({ full: false }),
          ).catch(() => {});
        }
      }
      try {
        await n.send("Marionette:Quit", { flags: ["eAttemptQuit"] });
      } catch { /* closes as it quits */ }
      if (d.restartedVersion !== NEW) {
        bad("the restarted Hune is not the new version", d.restartedVersion);
      }
      if (!done.some((x) => x.includes("update installed"))) {
        bad('the restarted Hune did not report "update installed"', done);
      }
      if (d.restartedCard) {
        bad(
          "the up-to-date Hune still shows a card",
          JSON.stringify(d.restartedCard),
          "visible bug",
        );
      }
      await sleep(3000);
      // Up to date: nothing downloaded is left in the profile.
      const left = existsSync(profileUpdate);
      d.updateFolderLeft = left;
      if (left) {
        bad(
          "hune-update/ is left in the profile after the update",
          "present",
          "cosmetic",
        );
      }
    } else {
      bad("the restarted Hune did not answer", `port ${port}`, "visible bug");
    }
  } finally {
    if (s) await quit(s).catch(() => {});
    await sleep(2000);
    killUnder(work);
    await server.shutdown();
    try {
      Deno.removeSync(work, { recursive: true });
    } catch { /* a file may still be held */ }
  }
}
