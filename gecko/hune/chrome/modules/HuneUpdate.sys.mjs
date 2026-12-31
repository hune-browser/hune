// SPDX-License-Identifier: MPL-2.0
//
// Hune's updater (docs/releases.md). Firefox's updater is off and removed
// from the package: it only installs MAR files signed by Mozilla's or
// Floorp's keys.
//
// At every launch, once the first window is up and the browser is idle
// ("browser-idle-startup", hune.manifest), Hune reads the release manifest
// written by hune/release.ts (hune.update.manifest: the latest GitHub
// release), checks its Ed25519 signature with the key this build carries
// (HuneBuild.mjs, from hune/release-public-key.txt), and compares versions.
// A release with a signed `rollout` under 100 goes only to the installs
// whose number, drawn once per version and kept in hune.update.rolloutDraw,
// is at most that share (staged rollout; nothing is sent anywhere); an
// install left out (or a share of 0) removes a copy it had already
// downloaded. A manifest signed before the newest one this install has seen
// (its signed `seq`, kept in hune.update.seq) is refused: an older signed
// manifest cannot be served again.
// When the release is newer, its Windows portable zip is downloaded into
// the profile (hune-update/) in the background and its size and SHA-256
// checked against the signed manifest.
//
// With an update server (hune.update.baseUrl set), Hune downloads only what
// changed: the manifest lists, with its SHA-256, a per-file list of the
// release (path, size, SHA-256, compressed size of every file). Hune
// compares it with the files of its install folder, downloads each changed
// file on its own (gzip, files/<sha256>.gz), checks its size and SHA-256
// and stages it in hune-update/files/; the install script then replaces
// those files only. The full zip is the fallback when too much changed
// (a runtime update). Only then the main menu button gets
// a dot and the main menu an entry, "Update ready, restart to update".
// The entry quits Hune and starts the install script (INSTALL_SCRIPT in
// HuneUpdateCore.mjs), which waits for Hune to exit, swaps the install
// folder and starts the new Hune.
//
// An install folder Hune cannot replace (an install for all users, in
// Program Files) gets nothing downloaded: the dot and an entry "Update
// available, download the installer" that opens the release page
// (hune.update.page).
//
// The update card (docs/auto-update.md; text in HuneUpdateCard.mjs): once
// a signed, newer release is being downloaded, a small card at the bottom
// right of every window says so, with the progress and no "Later" (the user
// has accepted); ready, it offers "Restart to update" and "Later". It never
// takes the focus and never restarts Hune by itself; "Later" hides it until
// the next launch (the dot and the menu entry stay). A failure after the card
// showed turns it into a quiet "Update stopped" with "Try again" and "Close";
// a failure before (offline, refused manifest) shows nothing. The release
// notes are not on the card: they are on the release page and in What's new.
//
// Linux and macOS update the same way, from the same signed manifest, with
// their own archive (pickFile) and install script (UNIX_INSTALL_SCRIPT):
// the whole install folder, or the whole Hune.app, is replaced. Where Hune
// cannot replace it (Flatpak, a system package, an app macOS runs from a
// read-only copy), or a release has no file for the system, it is only
// announced (`manual`), the button opening DOWNLOAD_PAGE.
//
// Nothing is offered without a valid signature and a matching file. A
// failure is written to the browser console ("[hune-update]").
// hune.update.enabled = false turns off the check at launch. Settings'
// "Check" still asks; a newer release is then offered, downloaded only
// after "Download and update", and the pref stays off. An update accepted and
// not installed yet is still finished at the next launch (acceptedWaits).

import { PUBLIC_KEY, VERSION } from "resource://hune-modules/HuneBuild.mjs";
import { readCapped } from "resource://hune-modules/HuneWallpaper.sys.mjs";
import {
  allowedUrl,
  changesText,
  checkDownload,
  checkSeq,
  compareVersions,
  hex,
  INDEX_MAX_BYTES,
  inRollout,
  INSTALL_SCRIPT,
  isSecurityRelease,
  MANIFEST_MAX_BYTES,
  parseIndex,
  parseManifest,
  pickFile,
  pickIndex,
  planUpdate,
  rolloutDraw,
  safeScriptArgument,
  savedNotesFor,
  UNIX_INSTALL_SCRIPT,
  updateUrls,
  verifyManifest,
} from "resource://hune-modules/HuneUpdateCore.mjs";
import { cardModel } from "resource://hune-modules/HuneUpdateCard.mjs";
import {
  ENABLED_PREF as PREF_WHATS_NEW,
  NOTES_PREF as PREF_NOTES,
} from "resource://hune-modules/HuneWhatsNewCore.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  AppConstants: "resource://gre/modules/AppConstants.sys.mjs",
});

const TAG = "[hune-update]";
const PREF_ENABLED = "hune.update.enabled";
/** true: download at once; false (default): ask first ("offered"). */
const PREF_AUTO = "hune.update.auto";
/** The version the user said yes to: asked once, not again at each launch. */
const PREF_ACCEPTED = "hune.update.accepted";
const PREF_MANIFEST = "hune.update.manifest";
const PREF_PAGE = "hune.update.page";
const PREF_BASE = "hune.update.baseUrl";
/** Linux and macOS: fixed here, never a pref's or the manifest's. */
const DOWNLOAD_PAGE = "https://hunebrowser.app/download";
/** AppConstants.platform → the name in the release's file names. */
const TARGET = { win: "windows", linux: "linux", macosx: "macos" };
const PARALLEL = 4;
const MENU_ITEM = "hune-appmenu-update";
const MENU_BUTTON = "PanelUI-menu-button";
const CHUNK = 4 * 1024 * 1024;

// English and French written; the others machine-drafted, to be reviewed
// (same rule as hune-theme/locale.ts).
const LABEL = {
  en: "Update ready, restart to update",
  fr: "Mise à jour prête, redémarrer pour l'installer",
  es: "Actualización lista, reinicia para actualizar",
  de: "Update bereit, zum Aktualisieren neu starten",
  it: "Aggiornamento pronto, riavvia per aggiornare",
  pt: "Atualização pronta, reinicie para atualizar",
  ru: "Обновление готово, перезапустите для установки",
  zh: "更新已就绪，重启以完成更新",
  ja: "アップデートの準備ができました。再起動して更新",
  ko: "업데이트 준비 완료, 다시 시작하여 업데이트",
  hi: "अपडेट तैयार है, अपडेट के लिए फिर से शुरू करें",
  ar: "التحديث جاهز، أعد التشغيل للتحديث",
};

// When the install folder cannot be replaced (see the top of this file).
const LABEL_AVAILABLE = {
  en: "Update available, download the installer",
  fr: "Mise à jour disponible, télécharger l'installeur",
  es: "Actualización disponible, descarga el instalador",
  de: "Update verfügbar, Installationsprogramm herunterladen",
  it: "Aggiornamento disponibile, scarica il programma di installazione",
  pt: "Atualização disponível, baixe o instalador",
  ru: "Доступно обновление, скачайте установщик",
  zh: "有可用更新，下载安装程序",
  ja: "アップデートがあります。インストーラーをダウンロード",
  ko: "업데이트가 있습니다. 설치 프로그램 다운로드",
  hi: "अपडेट उपलब्ध है, इंस्टॉलर डाउनलोड करें",
  ar: "يتوفر تحديث، نزّل المثبّت",
};

// A newer release is found and waits for the user's yes (state "offered").
const LABEL_OFFERED = {
  en: "Update available, download it",
  fr: "Mise à jour disponible, la télécharger",
  es: "Actualización disponible, descárgala",
  de: "Update verfügbar, herunterladen",
  it: "Aggiornamento disponibile, scaricalo",
  pt: "Atualização disponível, baixe-a",
  ru: "Доступно обновление, скачайте его",
  zh: "有可用更新，下载它",
  ja: "アップデートがあります。ダウンロード",
  ko: "업데이트가 있습니다. 다운로드",
  hi: "अपडेट उपलब्ध है, डाउनलोड करें",
  ar: "يتوفر تحديث، نزّله",
};

function label() {
  const lang = Services.locale.appLocaleAsBCP47.split("-")[0];
  // Off Windows there is no installer to speak of: "download it".
  const labels = state.status === "available" && !state.manual
    ? LABEL_AVAILABLE
    : state.status === "offered" || state.status === "available"
    ? LABEL_OFFERED
    : LABEL;
  return labels[lang] ?? labels.en;
}

/** idle, checking, offered, downloading, ready, available, failed */
const state = {
  status: "idle",
  /** a security release (signed `changes`): the card and the entry say so */
  security: false,
  /** "zip": the full zip; "files": only changed files, staged */
  mode: "zip",
  version: "",
  zip: "",
  sha256: "",
  page: "",
  /** files mode: the staging folder and the SHA-256 of its changes.txt */
  stage: "",
  /**
   * files mode: changes.txt and the staged files ({ sha256, size }), kept
   * in memory from the plan made with the signed list
   */
  changes: "",
  put: [],
  /** files mode: what was planned, for the console and tests */
  changed: 0,
  removed: 0,
  bytes: 0,
  /** bytes downloaded so far and in all (compressed; 0 if unknown) */
  done: 0,
  total: 0,
};
let started = false;
/** The check running now, so a second one ("Check" in settings) waits. */
let running = null;
/** The card was on screen during this check (a failure is told then only). */
let cardShown = false;
/** "Later": no card until the next check. */
let dismissed = false;
/** When the card was last repainted for progress (ms). */
let lastPaint = 0;
const CARD = "hune-update-card";
const HTML = "http://www.w3.org/1999/xhtml";
/** Observers ("hune-update-state"): the settings page follows the state. */
const TOPIC = "hune-update-state";
/** True from "Restart to update" until the quit goes on or is cancelled. */
let restarting = false;
/** The version the install script was started for (read at next start). */
const PREF_ATTEMPT = "hune.update.attempted";
/** A version whose install failed: the installer is offered for it. */
const PREF_FAILED = "hune.update.failedVersion";
/** Staged rollout: `<version>:<1-100>`, drawn once per version. */
const PREF_DRAW = "hune.update.rolloutDraw";
/** The highest signed `seq` seen (replay guard, checkSeq). */
const PREF_SEQ = "hune.update.seq";

function updateDir() {
  return PathUtils.join(PathUtils.profileDir, "hune-update");
}

function installDir() {
  return Services.dirsvc.get("XREExeF", Ci.nsIFile).parent.path;
}

function windows() {
  return lazy.AppConstants.platform === "win";
}

/**
 * What an update replaces: the install folder, on macOS the Hune.app bundle
 * (its files are never patched one by one: that breaks its signature). ""
 * when there is none to replace: not a bundle, or App Translocation (macOS
 * runs a read-only copy, not the app the user sees).
 */
function installRoot() {
  const exe = Services.dirsvc.get("XREExeF", Ci.nsIFile);
  if (lazy.AppConstants.platform !== "macosx") return exe.parent.path;
  // Hune.app/Contents/MacOS/<exe>
  const app = exe.parent.parent.parent.path;
  return app.endsWith(".app") && !app.includes("/AppTranslocation/") ? app : "";
}

function fail(message) {
  state.status = "failed";
  console.error(`${TAG} ${message}`);
  renderAll();
}

/**
 * The manifest cannot be reached (offline, or no release published yet: a
 * 404). Nothing to show and nothing to retry: one line in the console, as a
 * warning, and the next check is the next launch.
 */
function unreachable(message) {
  state.status = "idle";
  state.checked = "unreachable";
  console.warn(`${TAG} ${message}`);
  renderAll();
}

/**
 * Offers the release page (download the installer) for `version` instead
 * of an automatic update; false when no https page is set. Linux and macOS:
 * the download page, fixed here, and `security` is said on the card.
 */
function offerInstaller(version, why, security = false) {
  const page = windows()
    ? Services.prefs.getStringPref(PREF_PAGE, "")
    : DOWNLOAD_PAGE;
  if (!allowedUrl(page)) return false;
  Object.assign(state, {
    status: "available",
    version,
    page,
    done: 0,
    total: 0,
    ...(windows() ? {} : { manual: true, security }),
  });
  console.warn(`${TAG} Hune ${version}: ${why}; the release page is offered`);
  renderAll();
  return true;
}

/**
 * Whether an update the user said yes to still waits: newer than this build,
 * its folder still there (a release withdrawn since removes it). One whose
 * install failed no longer waits: the launch that finds the failure offers
 * the installer, the next ones ask nothing.
 */
async function acceptedWaits() {
  const version = Services.prefs.getStringPref(PREF_ACCEPTED, "");
  return !!version && compareVersions(version, VERSION) > 0 &&
    version !== Services.prefs.getStringPref(PREF_FAILED, "") &&
    await IOUtils.exists(updateDir());
}

/** Everything in hune-update/ but the install script's last report. */
async function clearDownloads(dir) {
  if (!(await IOUtils.exists(dir))) return;
  for (const child of await IOUtils.getChildren(dir)) {
    if (PathUtils.filename(child) !== "install.log") {
      await IOUtils.remove(child, { recursive: true });
    }
  }
}

async function sha256Hex(bytes) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
}

async function fetchManifest(url) {
  const res = await fetch(url, { cache: "no-store", credentials: "omit" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  // Read as it arrives, never more than the limit (no length, or a lie).
  const bytes = await readCapped(res, MANIFEST_MAX_BYTES, "manifest");
  return new TextDecoder().decode(bytes);
}

/** Counts bytes written into the card's progress (repainted, throttled). */
function progress(n) {
  state.done += n;
  // At most every 200 ms; the end of the download repaints anyway.
  if (Date.now() - lastPaint >= 200) renderAll();
}

/** Streams `url` into `target`, never more than the manifest's size. */
async function download(url, size, target) {
  const res = await fetch(url, { cache: "no-store", credentials: "omit" });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  await IOUtils.remove(target, { ignoreAbsent: true });
  const reader = res.body.getReader();
  let total = 0;
  let pending = [];
  let pendingBytes = 0;
  const flush = async () => {
    if (!pendingBytes) return;
    const buffer = new Uint8Array(pendingBytes);
    let offset = 0;
    for (const chunk of pending) {
      buffer.set(chunk, offset);
      offset += chunk.length;
    }
    await IOUtils.write(target, buffer, { mode: "appendOrCreate" });
    pending = [];
    pendingBytes = 0;
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > size) {
      await reader.cancel();
      throw new Error("larger than the signed manifest says");
    }
    progress(value.length);
    pending.push(value);
    pendingBytes += value.length;
    if (pendingBytes >= CHUNK) await flush();
  }
  await flush();
}

/** Size and SHA-256 of a file on disk, read in chunks off the main thread. */
async function hashFile(path) {
  const hash = Cc["@mozilla.org/security/hash;1"].createInstance(
    Ci.nsICryptoHash,
  );
  hash.init(Ci.nsICryptoHash.SHA256);
  const { size } = await IOUtils.stat(path);
  for (let offset = 0; offset < size; offset += CHUNK) {
    const bytes = await IOUtils.read(path, {
      offset,
      maxBytes: Math.min(CHUNK, size - offset),
    });
    hash.update(bytes, bytes.length);
  }
  const binary = hash.finish(false);
  return {
    size,
    sha256: hex(Uint8Array.from(binary, (c) => c.charCodeAt(0))),
  };
}

/**
 * Streams `url` (gzip) into `target`, unpacking it on the way: never more
 * than `compressed` bytes read nor `size` bytes written (a file larger
 * than the signed list says is cut off at once). Returns the size and
 * SHA-256 of what was written.
 */
async function downloadGzip(url, compressed, size, target) {
  const res = await fetch(url, { cache: "no-store", credentials: "omit" });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  let received = 0;
  const limit = new TransformStream({
    transform(chunk, controller) {
      received += chunk.length;
      if (received > compressed) {
        controller.error(new Error("larger than the signed list says"));
      } else {
        // The card counts what comes over the network (compressed).
        progress(chunk.length);
        controller.enqueue(chunk);
      }
    },
  });
  const reader = res.body.pipeThrough(limit)
    .pipeThrough(new DecompressionStream("gzip")).getReader();
  const hash = Cc["@mozilla.org/security/hash;1"].createInstance(
    Ci.nsICryptoHash,
  );
  hash.init(Ci.nsICryptoHash.SHA256);
  await IOUtils.write(target, new Uint8Array(0));
  let total = 0;
  let pending = [];
  let pendingBytes = 0;
  const flush = async () => {
    if (!pendingBytes) return;
    const buffer = new Uint8Array(pendingBytes);
    let offset = 0;
    for (const chunk of pending) {
      buffer.set(chunk, offset);
      offset += chunk.length;
    }
    await IOUtils.write(target, buffer, { mode: "append" });
    pending = [];
    pendingBytes = 0;
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > size) {
      await reader.cancel();
      throw new Error("unpacks larger than the signed list says");
    }
    hash.update(value, value.length);
    pending.push(value);
    pendingBytes += value.length;
    if (pendingBytes >= CHUNK) await flush();
  }
  await flush();
  const binary = hash.finish(false);
  return {
    size: total,
    sha256: hex(Uint8Array.from(binary, (c) => c.charCodeAt(0))),
  };
}

/** The per-file list: downloaded in memory, checked, unpacked, parsed. */
async function fetchIndex(url, file, version) {
  const res = await fetch(url, { cache: "no-store", credentials: "omit" });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > file.size) {
      await reader.cancel();
      throw new Error("larger than the signed manifest says");
    }
    chunks.push(value);
  }
  const gz = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    gz.set(chunk, offset);
    offset += chunk.length;
  }
  const reason = checkDownload(file, total, await sha256Hex(gz));
  if (reason) throw new Error(reason);
  const text = new TextDecoder().decode(
    await new Response(
      new Blob([gz]).stream().pipeThrough(new DecompressionStream("gzip")),
    ).arrayBuffer(),
  );
  if (text.length > INDEX_MAX_BYTES) throw new Error("too large");
  return parseIndex(text, version);
}

let getFileAttributes = null;

/**
 * Whether `path` is a reparse point: a symbolic link, a junction, or
 * anything else Windows redirects. nsIFile.isSymlink() is false for a
 * junction (checked on Firefox 161), hence Windows' own attributes. A path
 * whose attributes cannot be read counts as one.
 */
function reparsePoint(path) {
  if (!getFileAttributes) {
    const { ctypes } = ChromeUtils.importESModule(
      "resource://gre/modules/ctypes.sys.mjs",
    );
    getFileAttributes = ctypes.open("kernel32.dll").declare(
      "GetFileAttributesW",
      ctypes.winapi_abi,
      ctypes.uint32_t,
      ctypes.char16_t.ptr,
    );
  }
  const attributes = getFileAttributes(path);
  return attributes === 0xffffffff || (attributes & 0x400) !== 0; // FILE_ATTRIBUTE_REPARSE_POINT
}

/**
 * Every file of the install folder: lowercase relative path → path, size.
 * A symbolic link or junction is listed as `link` and never followed (a
 * cycle would never end; a copy through it would write elsewhere): the
 * plan then takes the full zip.
 */
async function listInstalled(root) {
  const out = new Map();
  const walk = async (dir, prefix) => {
    for (const child of await IOUtils.getChildren(dir)) {
      const rel = `${prefix}${PathUtils.filename(child)}`;
      if (reparsePoint(child)) {
        out.set(rel.toLowerCase(), { path: rel, size: 0, link: true });
        continue;
      }
      const info = await IOUtils.stat(child);
      if (info.type === "directory") await walk(child, `${rel}/`);
      else out.set(rel.toLowerCase(), { path: rel, size: info.size });
    }
  };
  await walk(root, "");
  return out;
}

/** Runs `fn` on every item, `n` at a time; the first error stops it. */
async function eachParallel(items, n, fn) {
  let next = 0;
  let error = null;
  const worker = async () => {
    while (!error && next < items.length) {
      try {
        await fn(items[next++]);
      } catch (e) {
        error ??= e;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
  if (error) throw error;
}

/**
 * The staged files still have the size and SHA-256 of the signed list.
 * `put` comes from memory (the plan made from the signed list), never from
 * a file on disk. Returns the reason they do not, or "".
 */
async function checkStaged(stage, put) {
  for (const f of put) {
    const file = PathUtils.join(stage, f.sha256);
    if (!(await IOUtils.exists(file))) return `${f.sha256} missing`;
    const h = await hashFile(file);
    const reason = checkDownload(
      { name: f.sha256, size: f.size, sha256: f.sha256 },
      h.size,
      h.sha256,
    );
    if (reason) return `${f.sha256}: ${reason}`;
  }
  return "";
}

/** What the install script wrote last time, in the console; then gone. */
async function reportLastInstall() {
  const file = PathUtils.join(updateDir(), "install.log");
  if (!(await IOUtils.exists(file))) return;
  const lines = (await IOUtils.readUTF8(file)).split(/\r?\n/).map((l) =>
    l.trim()
  ).filter(Boolean);
  const last = lines.at(-1) ?? "";
  if (last === "installed") {
    console.info(`${TAG} update installed: Hune ${VERSION}`);
    Services.prefs.clearUserPref(PREF_FAILED);
  } else if (last.startsWith("failed")) {
    console.error(`${TAG} the last update was not installed: ${last}`);
  } else {
    console.error(`${TAG} the install script stopped before its end`);
  }
  // Not installed: the same version is not tried again automatically,
  // the installer is offered instead (check()).
  const attempted = Services.prefs.getStringPref(PREF_ATTEMPT, "");
  if (last !== "installed" && attempted) {
    Services.prefs.setStringPref(PREF_FAILED, attempted);
  }
  Services.prefs.clearUserPref(PREF_ATTEMPT);
  await IOUtils.remove(file);
}

/**
 * Whether the install script could replace the install folder: it creates
 * `<folder>.update` next to it and renames the folder, so the folder that
 * holds it must be writable. Not true for Program Files without admin.
 */
async function installFolderReplaceable() {
  const root = installRoot();
  if (!root) return false;
  // Linux and macOS: the install script itself says, before any download,
  // with the same tests it makes again before the swap.
  if (!windows()) return await scriptAccepts(root);
  const probe = `${root}.hune-write-test`;
  try {
    await IOUtils.makeDirectory(probe, { ignoreExisting: true });
    await IOUtils.remove(probe, { recursive: true });
    return true;
  } catch {
    return false;
  }
}

/** `/bin/sh hune-update.sh check …`: true when it exits with 0. */
async function scriptAccepts(root) {
  const script = PathUtils.join(updateDir(), "hune-update.sh");
  await IOUtils.makeDirectory(updateDir(), { ignoreExisting: true });
  await IOUtils.writeUTF8(script, UNIX_INSTALL_SCRIPT);
  const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
  file.initWithPath("/bin/sh");
  const process = Cc["@mozilla.org/process/util;1"].createInstance(
    Ci.nsIProcess,
  );
  process.init(file);
  const args = [
    script,
    "check",
    root,
    PathUtils.profileDir,
    TARGET[lazy.AppConstants.platform],
  ];
  return await new Promise((resolve) => {
    process.runwAsync(args, args.length, {
      observe: (_subject, topic) =>
        resolve(topic === "process-finished" && process.exitValue === 0),
    });
  });
}

/**
 * Linux and macOS: the install script keeps the previous version in
 * `<install>.hune-update` until the new one has started. This is that start.
 * Only a folder carrying the script's marker, and no script at work.
 */
async function removePreviousVersion() {
  const root = installRoot();
  if (!root) return;
  const work = `${root}.hune-update`;
  if (
    await IOUtils.exists(PathUtils.join(work, ".hune-update")) &&
    !(await IOUtils.exists(PathUtils.join(work, "lock")))
  ) {
    await IOUtils.remove(work, { recursive: true });
  }
}

function render(win) {
  renderMenu(win);
  paintCard(win);
}

function renderMenu(win) {
  const doc = win.document;
  const ready = state.status === "ready" || state.status === "available" ||
    state.status === "offered";
  doc.getElementById(MENU_BUTTON)?.toggleAttribute("hune-update", ready);
  let item = doc.getElementById(MENU_ITEM);
  if (!item && ready) {
    const body = doc.querySelector("#appMenu-mainView > .panel-subview-body");
    if (!body) return; // the menu is built when it first opens
    item = doc.createXULElement("toolbarbutton");
    item.id = MENU_ITEM;
    item.className = "subviewbutton";
    item.addEventListener("command", () => {
      if (state.status === "available") {
        win.openTrustedLinkIn(state.page, "tab");
        win.PanelUI?.hide();
      } else if (state.status === "offered") {
        win.PanelUI?.hide();
        HuneUpdate.accept();
      } else {
        HuneUpdate.restartToUpdate();
      }
    });
    body.prepend(item);
  }
  if (item) {
    item.setAttribute("label", label());
    item.hidden = !ready;
  }
}

/** The card's model now, or null: none after "Later" or when idle. */
function model() {
  if (dismissed) return null;
  return cardModel(
    {
      status: state.status,
      version: state.version,
      security: state.security,
      manual: state.manual,
      done: state.done,
      total: state.total,
    },
    Services.locale.appLocaleAsBCP47,
    cardShown,
  );
}

function button(doc, action, text, win) {
  const b = doc.createElementNS(HTML, "button");
  b.className = `hune-update-${action}`;
  b.textContent = text;
  b.addEventListener("click", () => {
    if (action === "restart") {
      HuneUpdate.restartToUpdate();
    } else if (action === "accept") {
      HuneUpdate.accept();
    } else if (action === "download") {
      win.openTrustedLinkIn(state.page, "tab");
      HuneUpdate.later();
    } else if (action === "retry") {
      HuneUpdate.check();
    } else {
      HuneUpdate.later();
    }
  });
  return b;
}

/**
 * Draws (or updates in place) the card in one window. Not a dialog: it
 * takes no focus, the user may be typing; Escape inside it is "Later".
 */
function paintCard(win) {
  const doc = win.document;
  const m = model();
  let card = doc.getElementById(CARD);
  if (!m) {
    card?.remove();
    return;
  }
  if (!doc.body) return;
  cardShown = true;
  if (!card) {
    const el = (tag, cls, ...children) => {
      const e = doc.createElementNS(HTML, tag);
      if (cls) e.className = cls;
      e.append(...children);
      return e;
    };
    const title = el("div", "hune-update-title");
    title.setAttribute("aria-live", "polite");
    const track = el("div", "hune-update-bar", el("span", ""));
    track.setAttribute("role", "progressbar");
    track.setAttribute("aria-valuemin", "0");
    track.setAttribute("aria-valuemax", "100");
    const x = el("button", "hune-update-x");
    x.addEventListener("click", () => HuneUpdate.later());
    card = el(
      "div",
      "",
      el("div", "hune-update-words", title, el("div", "hune-update-text")),
      x,
      el(
        "div",
        "hune-update-progress",
        track,
        el("span", "hune-update-amount"),
      ),
      el("div", "hune-update-actions"),
    );
    card.id = CARD;
    card.setAttribute("role", "region");
    card.addEventListener("keydown", (e) => {
      if (e.key === "Escape") HuneUpdate.later();
    });
    doc.body.append(card);
  }
  card.setAttribute("kind", m.kind);
  card.setAttribute("aria-label", m.title);
  // Above the default browser reminder when both are shown.
  card.toggleAttribute(
    "above-reminder",
    !!doc.getElementById("hune-default-reminder"),
  );
  card.querySelector(".hune-update-title").textContent = m.title;
  const text = card.querySelector(".hune-update-text");
  text.textContent = m.text;
  text.hidden = !m.text;
  const x = card.querySelector(".hune-update-x");
  x.hidden = !m.closeLabel;
  x.setAttribute("aria-label", m.closeLabel);
  x.title = m.closeLabel;
  const bar = card.querySelector(".hune-update-progress");
  bar.hidden = !m.progress;
  if (m.progress) {
    const pct = Math.round(m.progress.fraction * 100);
    const track = bar.querySelector(".hune-update-bar");
    // No total yet (the install folder is being compared): a moving gust.
    track.toggleAttribute("indeterminate", !m.progress.text);
    track.setAttribute("aria-valuenow", String(pct));
    track.firstElementChild.style.inlineSize = `${pct}%`;
    bar.querySelector(".hune-update-amount").textContent = m.progress.text;
  }
  const actions = card.querySelector(".hune-update-actions");
  actions.hidden = !m.actions.length;
  const key = JSON.stringify(m.actions);
  if (actions.dataset.key !== key) {
    actions.dataset.key = key;
    actions.replaceChildren(
      ...m.actions.map(([action, words]) => button(doc, action, words, win)),
    );
  }
}

function renderAll() {
  lastPaint = Date.now();
  for (const win of Services.wm.getEnumerator("navigator:browser")) {
    try {
      render(win);
    } catch (e) {
      console.error(`${TAG} could not draw the update state: ${e}`);
    }
  }
  try {
    Services.obs.notifyObservers(null, TOPIC);
  } catch { /* no observer service (unit tests) */ }
}

function launchScript(script, args) {
  const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
  file.initWithPath(script);
  const process = Cc["@mozilla.org/process/util;1"].createInstance(
    Ci.nsIProcess,
  );
  process.init(file);
  process.startHidden = true;
  process.noShell = true;
  process.runw(false, args, args.length);
}

export const HuneUpdate = {
  /** "browser-idle-startup" (hune.manifest): once per launch. */
  startup() {
    if (started) return;
    started = true;
    // A language switched in the settings redraws the card at once.
    Services.obs.addObserver(
      { observe: renderAll },
      "intl:app-locales-changed",
    );
    if (!windows()) {
      removePreviousVersion().catch((e) =>
        console.warn(`${TAG} could not remove the previous version: ${e}`)
      );
    }
    this.check({ atLaunch: true });
  },

  /** "Later" (or "Close"): no card until the next check. */
  later() {
    dismissed = true;
    renderAll();
  },

  /**
   * "Download and update": the user said yes to the release the card or the
   * menu offers. Nothing was downloaded before this (state "offered"). The
   * offer may be hours old: the whole check runs again, so a release
   * withdrawn since is not installed and another one is offered in its turn.
   */
  accept() {
    if (state.status !== "offered" || running) return Promise.resolve();
    Services.prefs.setStringPref(PREF_ACCEPTED, state.version);
    running = this._check({ asked: true }).catch((e) =>
      fail(`update failed: ${e}`)
    )
      .finally(() => {
        running = null;
        renderAll();
      });
    return running;
  },

  /** "browser-window-delayed-startup" (hune.manifest): every window. */
  initWindow(win) {
    win.document.addEventListener("ViewShowing", (e) => {
      if (e.target?.id === "appMenu-mainView") renderMenu(win);
    }, true);
    render(win);
  },

  get state() {
    return { ...state };
  },

  /**
   * One check at a time: a second call while one runs waits for it. A
   * release already downloaded and checked stays as it is until the
   * restart (a newer one is found at the next launch).
   */
  check({ atLaunch = false } = {}) {
    if (state.status === "ready" || state.status === "downloading") {
      return running ?? Promise.resolve();
    }
    running ??= this._check({ atLaunch }).catch((e) =>
      fail(`check failed: ${e}`)
    )
      .finally(() => {
        running = null;
        renderAll();
      });
    return running;
  },

  /**
   * atLaunch: the check Hune makes by itself. asked: the user's yes to an
   * offered release; the card stays, and says when it fails.
   */
  async _check({ atLaunch = false, asked = false } = {}) {
    dismissed = false;
    cardShown = asked;
    // `checked`: what the last check got from the server, "ok",
    // "unreachable" or "" (none made): Settings answers its button with it.
    Object.assign(state, { done: 0, total: 0, security: false, checked: "" });
    const automatic = Services.prefs.getBoolPref(PREF_ENABLED, true);
    if (atLaunch && !automatic && !(await acceptedWaits())) {
      console.info(`${TAG} off (${PREF_ENABLED} = false)`);
      return;
    }
    if (!PUBLIC_KEY) {
      console.warn(`${TAG} this build carries no release key: no check`);
      return;
    }
    await reportLastInstall();
    const urls = updateUrls(
      Services.prefs.getStringPref(PREF_BASE, ""),
      Services.prefs.getStringPref(PREF_MANIFEST, ""),
    );
    if (!urls) {
      fail(
        `${PREF_BASE} or ${PREF_MANIFEST} is not an https address: no check`,
      );
      return;
    }
    const url = urls.manifest;
    state.status = asked ? "downloading" : "checking";
    if (asked) renderAll();
    let text;
    try {
      text = await fetchManifest(url);
    } catch (e) {
      unreachable(
        `no release manifest at ${url} (${
          e.message ?? e
        }); will look again at the next launch`,
      );
      if (asked) fail("not downloaded: the release cannot be checked again");
      return;
    }
    let manifest;
    try {
      manifest = parseManifest(text);
    } catch (e) {
      fail(`release manifest refused: ${e.message ?? e}`);
      return;
    }
    if (
      !(await verifyManifest(manifest.body, manifest.signature, PUBLIC_KEY))
    ) {
      fail("release manifest refused: its signature is not this build's key");
      return;
    }
    const { body } = manifest;
    const seq = checkSeq(body.seq, Services.prefs.getStringPref(PREF_SEQ, ""));
    if (!seq.ok) {
      fail(
        "release manifest refused: signed before one already seen (an old manifest served again)",
      );
      return;
    }
    Services.prefs.setStringPref(PREF_SEQ, seq.saved);
    state.checked = "ok";
    if (compareVersions(body.version, VERSION) <= 0) {
      console.info(`${TAG} Hune ${VERSION} is up to date (${body.version})`);
      await IOUtils.remove(updateDir(), {
        recursive: true,
        ignoreAbsent: true,
      });
      state.status = "idle";
      return;
    }
    if (body.rollout !== undefined && body.rollout < 100) {
      const { draw, saved } = rolloutDraw(
        Services.prefs.getStringPref(PREF_DRAW, ""),
        body.version,
      );
      Services.prefs.setStringPref(PREF_DRAW, saved);
      if (!inRollout(body, draw)) {
        console.info(
          `${TAG} Hune ${body.version} is offered to ${body.rollout}% of installs for now; not this one yet`,
        );
        // A copy downloaded before the share was lowered (a rollout
        // stopped at 0) is not kept for a later restart.
        await IOUtils.remove(updateDir(), {
          recursive: true,
          ignoreAbsent: true,
        });
        state.status = "idle";
        return;
      }
    }
    // Saved for the What's new page after the update restarts (#182); not
    // when the user turned that page off.
    try {
      if (Services.prefs.getBoolPref(PREF_WHATS_NEW, true)) {
        Services.prefs.setStringPref(
          PREF_NOTES,
          JSON.stringify({
            version: body.version,
            ...savedNotesFor(body, Services.locale.appLocaleAsBCP47),
            date: body.date,
          }),
        );
      } else {
        Services.prefs.clearUserPref(PREF_NOTES);
      }
    } catch (e) {
      console.warn(`${TAG} could not save the release notes: ${e}`);
    }
    const security = isSecurityRelease(body);
    if (
      body.version === Services.prefs.getStringPref(PREF_FAILED, "") &&
      offerInstaller(
        body.version,
        "its automatic install failed last time",
        security,
      )
    ) {
      return;
    }
    if (!(await installFolderReplaceable())) {
      const page = windows()
        ? Services.prefs.getStringPref(PREF_PAGE, "")
        : DOWNLOAD_PAGE;
      if (!allowedUrl(page)) {
        fail(
          `${PREF_PAGE} is not an https address: Hune ${body.version} not offered`,
        );
        return;
      }
      Object.assign(state, {
        status: "available",
        version: body.version,
        page,
        ...(windows() ? {} : { manual: true, security }),
      });
      console.info(
        `${TAG} Hune ${body.version} is out; this install folder cannot be replaced (installed for all users?): nothing downloaded, the release page is offered`,
      );
      renderAll();
      return;
    }
    // The only Linux build is x86_64.
    const otherCpu = lazy.AppConstants.platform === "linux" &&
      !Services.appinfo.XPCOMABI.startsWith("x86_64");
    const file = otherCpu
      ? null
      : pickFile(body, TARGET[lazy.AppConstants.platform]);
    if (!file && !windows()) {
      offerInstaller(body.version, "it has no file for this system", security);
      return;
    }
    if (!file) {
      fail(`release ${body.version} has no Windows portable zip`);
      return;
    }
    const dir = updateDir();
    await IOUtils.makeDirectory(dir, { ignoreExisting: true });
    // From here the card shows (its title needs the version).
    state.version = body.version;
    const zip = PathUtils.join(dir, file.name);
    let reason = "not downloaded";
    if (await IOUtils.exists(zip)) {
      const h = await hashFile(zip);
      reason = checkDownload(file, h.size, h.sha256);
    }
    const ctx = { body, urls, url, text, file, dir, zip, reason };
    // Nothing is downloaded before the user says yes, unless they chose
    // to download updates without asking (and automatic updates are on). A
    // copy already downloaded and checked needs no download: it is ready.
    const wanted =
      (automatic && Services.prefs.getBoolPref(PREF_AUTO, false)) ||
      Services.prefs.getStringPref(PREF_ACCEPTED, "") === body.version;
    if (reason && !wanted) {
      // A yes to another version is over: with automatic updates off, the
      // next launch asks nothing.
      Services.prefs.clearUserPref(PREF_ACCEPTED);
      Object.assign(state, {
        status: "offered",
        security: isSecurityRelease(body),
      });
      console.info(
        `${TAG} Hune ${body.version} is out; nothing is downloaded until the user accepts`,
      );
      renderAll();
      return;
    }
    await this._install(ctx);
  },

  /** The download (or the files) of an accepted or automatic update. */
  async _install({ body, urls, url, text, file, dir, zip, reason }) {
    // A zip already downloaded and checked is used as is; otherwise, with
    // an update server, only the changed files when that is smaller.
    // Changed files only: Windows. Elsewhere the whole archive.
    const index = windows() && urls.files ? pickIndex(body, "windows") : null;
    if (reason && index) {
      let staged;
      try {
        staged = await this.stageFiles(body, index, file, urls);
      } catch (e) {
        await clearDownloads(dir);
        fail(`update ${body.version} refused: ${e.message ?? e}`);
        return;
      }
      if (staged) {
        renderAll();
        return;
      }
    }
    Object.assign(state, { mode: "zip", stage: "", changes: "", put: [] });
    if (reason) {
      await clearDownloads(dir);
      Object.assign(state, {
        status: "downloading",
        done: 0,
        total: file.size,
      });
      renderAll();
      const part = `${zip}.part`;
      try {
        await download(new URL(file.name, url).href, file.size, part);
        const h = await hashFile(part);
        reason = checkDownload(file, h.size, h.sha256);
      } catch (e) {
        reason = String(e.message ?? e);
      }
      if (reason) {
        await IOUtils.remove(part, { ignoreAbsent: true });
        fail(`download of ${file.name} refused: ${reason}`);
        return;
      }
      await IOUtils.move(part, zip);
    }
    await IOUtils.writeUTF8(PathUtils.join(dir, "hune-release.json"), text);
    Object.assign(state, {
      status: "ready",
      version: body.version,
      zip,
      sha256: file.sha256,
    });
    console.info(`${TAG} Hune ${body.version} downloaded and checked`);
    renderAll();
  },

  /**
   * Files mode: stages only the files that differ from the install folder.
   * Returns true when staged (state "ready"), false when the full zip is
   * the better download (plan "zip"); throws when something does not match
   * the signed manifest or a download fails.
   */
  async stageFiles(body, index, zipFile, urls) {
    const dir = updateDir();
    const stage = PathUtils.join(dir, "files");
    // Nothing staged on disk is trusted: the list, the comparison and
    // changes.txt are made again from the signed manifest at every launch.
    // Only staged files whose SHA-256 the new plan needs are kept.
    Object.assign(state, { status: "downloading", done: 0, total: 0 });
    renderAll();
    const files = await fetchIndex(
      new URL(index.name, urls.manifest).href,
      index,
      body.version,
    );
    const root = installDir();
    const installed = await listInstalled(root);
    // Pack files too: one with the release's SHA-256 is kept (planUpdate).
    for (const f of [...files.files, ...(files.packs ?? [])]) {
      const have = installed.get(f.path.toLowerCase());
      if (!have || have.size !== f.size) continue;
      try {
        have.sha256 = (await hashFile(
          PathUtils.join(root, ...have.path.split("/")),
        )).sha256;
      } catch {
        // unreadable: downloaded again
      }
    }
    const plan = planUpdate(files, installed, zipFile.size);
    if (plan.mode === "zip") {
      console.info(`${TAG} Hune ${body.version}: full zip (${plan.reason})`);
      return false;
    }
    // Throws on any path that is not safeRelativePath (planUpdate already
    // refused them; checked again where the script's input is written).
    const listText = changesText(plan);
    const unique = [...new Map(plan.put.map((f) => [f.sha256, f])).values()];
    const needed = new Set(unique.map((f) => f.sha256));
    for (const child of await IOUtils.getChildren(dir)) {
      const name = PathUtils.filename(child);
      if (name !== "install.log" && name !== "files") {
        await IOUtils.remove(child, { recursive: true });
      }
    }
    await IOUtils.makeDirectory(stage, { ignoreExisting: true });
    for (const child of await IOUtils.getChildren(stage)) {
      if (!needed.has(PathUtils.filename(child))) {
        await IOUtils.remove(child, { recursive: true });
      }
    }
    state.total = unique.reduce((n, f) => n + f.compressed, 0);
    renderAll();
    await eachParallel(unique, PARALLEL, async (f) => {
      const target = PathUtils.join(stage, f.sha256);
      if (
        (await IOUtils.exists(target)) && !(await checkStaged(stage, [f]))
      ) {
        progress(f.compressed);
        return; // staged by an earlier launch, still the signed bytes
      }
      let reason;
      try {
        const h = await downloadGzip(
          `${urls.files}${f.sha256}.gz`,
          f.compressed,
          f.size,
          target,
        );
        reason = checkDownload(
          { name: f.path, size: f.size, sha256: f.sha256 },
          h.size,
          h.sha256,
        );
      } catch (e) {
        reason = String(e.message ?? e);
      }
      if (reason) throw new Error(`${f.path}: ${reason}`);
    });
    await IOUtils.writeUTF8(PathUtils.join(stage, "changes.txt"), listText);
    Object.assign(state, {
      status: "ready",
      mode: "files",
      version: body.version,
      stage,
      sha256: await sha256Hex(new TextEncoder().encode(listText)),
      zip: "",
      changes: listText,
      put: unique.map((f) => ({ sha256: f.sha256, size: f.size })),
      changed: plan.put.length,
      removed: plan.remove.length,
      bytes: plan.bytes,
    });
    console.info(
      `${TAG} Hune ${body.version}: ${plan.put.length} changed file(s) downloaded and checked (${plan.bytes} bytes), ${plan.remove.length} to remove`,
    );
    return true;
  },

  /** The menu entry: quit, and let the install script do the rest. */
  async restartToUpdate() {
    if (state.status !== "ready" || restarting) return;
    restarting = true;
    try {
      await this._restartToUpdate();
    } finally {
      // Still set while the quit goes on: Hune is closing.
      if (!Services.startup.shuttingDown) restarting = false;
    }
  },

  async _restartToUpdate() {
    const exe = Services.dirsvc.get("XREExeF", Ci.nsIFile);
    if (windows() && exe.leafName.toLowerCase() !== "hune.exe") {
      fail(`not started from hune.exe (${exe.leafName}): not installed`);
      return;
    }
    const dir = updateDir();
    const root = installRoot();
    if (!root) {
      fail("this Hune cannot replace itself: not installed");
      return;
    }
    if (state.mode === "files") {
      // changes.txt is written again from memory (whatever is on disk now)
      // and each staged file hashed again, right before the swap; the
      // script checks changes.txt against the SHA-256 kept in memory.
      await IOUtils.writeUTF8(
        PathUtils.join(state.stage, "changes.txt"),
        state.changes,
      );
      const reason = await checkStaged(state.stage, state.put);
      if (reason) {
        await clearDownloads(dir);
        fail(`staged update refused: ${reason}`);
        renderAll();
        return;
      }
    }
    const script = PathUtils.join(
      dir,
      windows() ? "hune-update.cmd" : "hune-update.sh",
    );
    const args = [
      String(Services.appinfo.processID),
      root,
      state.mode === "files" ? state.stage : state.zip,
      state.sha256,
      PathUtils.profileDir,
      PathUtils.join(dir, "install.log"),
      state.version,
      windows() ? state.mode : TARGET[lazy.AppConstants.platform],
    ];
    // /bin/sh gets each argument as it is: only cmd.exe needs this.
    if (windows() && !args.every(safeScriptArgument)) {
      await clearDownloads(dir);
      if (
        !offerInstaller(
          state.version,
          "a folder name holds a character the install script cannot take",
        )
      ) {
        fail("a folder name holds a character the install script cannot take");
        renderAll();
      }
      return;
    }
    await IOUtils.writeUTF8(
      script,
      windows() ? INSTALL_SCRIPT : UNIX_INSTALL_SCRIPT,
    );
    // The script starts only once the quit is certain: a quit cancelled
    // by a page ("Leave page?") leaves everything as it was.
    const observer = {
      observe() {
        Services.obs.removeObserver(observer, "quit-application-granted");
        Services.prefs.setStringPref(PREF_ATTEMPT, state.version);
        // The next start runs this version: What's new opens there (#252).
        Services.prefs.setStringPref("hune.update.pendingWhatsNew", state.version);
        try {
          if (windows()) launchScript(script, args);
          else launchScript("/bin/sh", [script, ...args]);
        } catch (e) {
          console.error(`${TAG} could not start the install script: ${e}`);
        }
      },
    };
    Services.obs.addObserver(observer, "quit-application-granted");
    const cancel = Cc["@mozilla.org/supports-PRBool;1"].createInstance(
      Ci.nsISupportsPRBool,
    );
    Services.obs.notifyObservers(cancel, "quit-application-requested");
    if (cancel.data) {
      Services.obs.removeObserver(observer, "quit-application-granted");
      return;
    }
    Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit);
    if (!Services.startup.shuttingDown) {
      Services.obs.removeObserver(observer, "quit-application-granted");
    }
  },
};
