// SPDX-License-Identifier: MPL-2.0
//
// Import from the other browsers on this computer, for Hune's settings
// (about:settings#import) and welcome pages. Everything is read on this
// device and written into this profile; nothing is sent anywhere.
//
// Two families:
//  - Chromium browsers (Chrome, Edge, Brave, Opera, Vivaldi...) and Safari
//    go through Firefox's own migrators (MigrationUtils): bookmarks,
//    history, passwords where the system lets them be read and form data.
//  - Gecko browsers (Firefox, LibreWolf, Zen, Waterfox): Firefox only
//    imports these at the start of a new profile, by copying the files, so
//    Hune reads them itself, from copies in a temporary folder that is
//    deleted afterwards: bookmarks, history (the last 90 days, or all of it
//    when asked, in chunks so the interface stays usable), cookies (sites
//    stay signed in) and the open tabs (as sleeping tabs). Their extensions
//    are offered as a list to install from addons.mozilla.org; nothing
//    installs without a click. Chromium extensions are listed by name only.
//
// Passwords (every browser, on every system) come through the browser's
// own CSV export, read by Firefox's LoginCSVImport. That file holds every password in clear text, so once
// it is read Hune offers to delete it. The file picker opens only when the
// user clicks "Choose the passwords file". Passwords and cookies are never
// logged.

"use strict";

(() => {
  const t = globalThis.HuneI18n?.t ?? ((s) => s);
  const fmt = (s, values) => t(s).replace(/\{(\w+)\}/g, (_, k) => String(values[k] ?? ""));
  const load = (uri) => ChromeUtils.importESModule(uri);
  const MIGRATION = "moz-src:///browser/components/migration/MigrationUtils.sys.mjs";
  const CHROMIUM_MIGRATORS = "moz-src:///browser/components/migration/ChromeProfileMigrator.sys.mjs";

  const OS = Services.appinfo.OS; // WINNT, Darwin, Linux
  const core = load("resource://hune-modules/HuneImportCore.mjs");
  const firstRun = load("resource://hune-modules/HuneFirstRun.sys.mjs");
  const MAX_TABS = firstRun.MAX_TABS;

  // What can be imported, in the order shown.
  const KINDS = [
    ["bookmarks", "Bookmarks"],
    ["history", "History"],
    ["tabs", "Open tabs"],
    ["spaces", "Spaces and pinned tabs"],
    ["cookies", "Cookies (stay signed in)"],
    ["passwords", "Passwords"],
    ["formdata", "Form data"],
  ];

  // ---------------------------------------------------------- Chromium

  const CHROMIUM_NAMES = {
    chrome: "Chrome",
    "chrome-beta": "Chrome Beta",
    "chrome-dev": "Chrome Dev",
    canary: "Chrome Canary",
    chromium: "Chromium",
    "chromium-edge": "Edge",
    "chromium-edge-beta": "Edge Beta",
    "chromium-360se": "360 Secure Browser",
    brave: "Brave",
    vivaldi: "Vivaldi",
    opera: "Opera",
    "opera-gx": "Opera GX",
    safari: "Safari",
    arc: "Arc",
  };

  // What can and cannot come in from the browser picked (core.importCapabilities).
  function capabilityText(source, profile) {
    const c = core.importCapabilities(source.key, profile.kinds, profile.csvPasswords);
    const label = (k) => t(KINDS.find(([x]) => x === k)[1]);
    const parts = [];
    if (c.experimental) parts.push(t("Experimental."));
    if (c.can.length) parts.push(fmt("Can come in: {list}.", { list: c.can.map(label).join(", ") }));
    if (c.cannot.length) parts.push(fmt("Cannot come in: {list}.", { list: c.cannot.map(label).join(", ") }));
    if (c.csv) parts.push(t("Passwords come in through a file you export from the browser."));
    if (c.topFolders) parts.push(t("Folders keep only their top level."));
    if (c.notes.includes("visits") && c.can.includes("history")) parts.push(t("Pages without visits are not imported."));
    if (c.notes.includes("cookies") && c.can.includes("cookies")) parts.push(t("Sign-ins come in from every container; a second account of a site goes to a space with its own cookies."));
    if (c.notes.includes("lockedSignins") && c.can.includes("cookies")) parts.push(t("Sign-ins the browser locks to itself stay behind: sign in again on those sites."));
    if (c.notes.includes("defaultBookmarks") && c.can.includes("bookmarks")) parts.push(t("The browser's own default bookmarks are not imported."));
    const tabs = c.can.includes("tabs") || c.can.includes("spaces");
    if (c.notes.includes("groups") && tabs) parts.push(t("Tab group colours and saved groups are not kept."));
    if (c.notes.includes("unnamedGroups") && tabs) parts.push(t("Tab groups without a name open as ordinary tabs."));
    if (c.notes.includes("containers") && tabs) parts.push(t("Containers are not kept: their tabs open as ordinary tabs."));
    if (c.notes.includes("edgeWorkspaces")) parts.push(t("Workspaces and collections are not kept."));
    if (c.notes.includes("operaWorkspaces")) parts.push(t("Workspaces are not kept."));
    return parts.join(" ");
  }

  // Where each Chromium browser keeps its password manager, to explain the
  // CSV export.
  const EXPORT_STEPS = {
    gecko: "In {name}: Passwords (about:logins), the ⋯ menu, Export passwords.",
    chromium: "In {name}: Settings, Passwords, Export passwords (a .csv file).",
    safari: "In Safari: File, Export, Passwords (a .csv file).",
  };

  function chromiumTypes(MigrationUtils, bits) {
    const R = MigrationUtils.resourceTypes;
    const kinds = [];
    if (bits & R.BOOKMARKS) kinds.push("bookmarks");
    if (bits & R.HISTORY) kinds.push("history");
    if (bits & R.PASSWORDS) kinds.push("passwords");
    if (bits & R.FORMDATA) kinds.push("formdata");
    return kinds;
  }

  // Where each Chromium browser keeps its profiles, from the folder named
  // below (LocalAppData on Windows, Application Support, ~/.config).
  const CHROMIUM_DATA = {
    chrome: { win: "Google/Chrome/User Data", mac: "Google/Chrome", linux: "google-chrome" },
    "chromium-edge": { win: "Microsoft/Edge/User Data", mac: "Microsoft Edge", linux: "microsoft-edge" },
    brave: {
      win: "BraveSoftware/Brave-Browser/User Data",
      mac: "BraveSoftware/Brave-Browser",
      linux: "BraveSoftware/Brave-Browser",
    },
    vivaldi: { win: "Vivaldi/User Data", mac: "Vivaldi", linux: "vivaldi" },
    arc: { win: "Arc/User Data", mac: "Arc/User Data" },
  };

  // Linux: a browser from Snap or Flatpak keeps its profiles in its own
  // folder, which Firefox's migrator does not all know. From the home folder.
  const CHROMIUM_LINUX = {
    chrome: {
      migrator: "ChromeProfileMigrator",
      roots: [".config/google-chrome", ".var/app/com.google.Chrome/config/google-chrome"],
    },
    chromium: {
      migrator: "ChromiumProfileMigrator",
      roots: [
        ".config/chromium",
        "snap/chromium/common/chromium",
        ".var/app/org.chromium.Chromium/config/chromium",
      ],
    },
    brave: {
      migrator: "BraveProfileMigrator",
      roots: [
        ".config/BraveSoftware/Brave-Browser",
        "snap/brave/current/.config/BraveSoftware/Brave-Browser",
        ".var/app/com.brave.Browser/config/BraveSoftware/Brave-Browser",
      ],
    },
    "chromium-edge": {
      migrator: "ChromiumEdgeMigrator",
      roots: [".config/microsoft-edge", ".var/app/com.microsoft.Edge/config/microsoft-edge"],
    },
    opera: {
      migrator: "OperaProfileMigrator",
      roots: [".config/opera", "snap/opera/current/.config/opera", ".var/app/com.opera.Opera/config/opera"],
    },
    vivaldi: {
      migrator: "VivaldiProfileMigrator",
      roots: [
        ".config/vivaldi",
        "snap/vivaldi/current/.config/vivaldi",
        ".var/app/com.vivaldi.Vivaldi/config/vivaldi",
      ],
    },
  };

  // The one used last among those installed, or null.
  async function chromiumLinuxDir(key) {
    if (OS !== "Linux" || !Object.hasOwn(CHROMIUM_LINUX, key)) return null;
    let best = null;
    let newest = -1;
    for (const rel of CHROMIUM_LINUX[key].roots) {
      const dir = join(baseDir(), rel);
      const state = PathUtils.join(dir, "Local State");
      if (!(await exists(state))) continue;
      const date = await mtime(state);
      if (date > newest) [best, newest] = [dir, date];
    }
    return best;
  }

  // Firefox's migrator for that folder: its own instance, told where to read;
  // null when it finds nothing there. Never another install's: Hune's readers
  // use the same folder.
  async function chromiumLinuxMigrator(key, dir) {
    const migrator = new (load(CHROMIUM_MIGRATORS)[CHROMIUM_LINUX[key].migrator])();
    migrator._chromeUserDataPath = dir;
    return await migrator.isSourceAvailable() ? migrator : null;
  }

  // The extensions of a Chromium profile, read from their folders: name,
  // store id, icon (RC6, A10). They are not Firefox extensions: the
  // Extensions step offers the addons.mozilla.org version when one is
  // known (core.amoEquivalent), else lists them greyed.
  const CHROMIUM_EXT_DATA = {
    ...CHROMIUM_DATA,
    chromium: { win: "Chromium/User Data", mac: "Chromium", linux: "chromium" },
    opera: { win: "Opera Software/Opera Stable", mac: "com.operasoftware.Opera", linux: "opera", roaming: true, flat: true },
    "opera-gx": { win: "Opera Software/Opera GX Stable", mac: "com.operasoftware.OperaGX", linux: "opera-gx", roaming: true, flat: true },
  };
  const ROAMING_KEY = "AppData";
  const ARC_SEEN_PREF = "hune.import.arcTabs";
  const ARC_SALT_PREF = "hune.import.arcSalt";
  // Arc on macOS keeps its profile in Application Support/Arc (as Firefox's
  // own Arc migrator looks for it); on Windows in its Store package.
  async function arcUserDataDir() {
    if (OS === "Darwin") return PathUtils.join(baseDir(), "Arc", "User Data");
    if (OS !== "WINNT") return null;
    const local = Services.dirsvc.get("LocalAppData", Ci.nsIFile).path;
    let names = [];
    try {
      const children = await IOUtils.getChildren(PathUtils.join(local, "Packages"));
      names = children.map((p) => PathUtils.filename(p));
    } catch (_) { /* no Packages folder */ }
    const candidates = core.arcUserDataCandidates(local, names);
    for (const dir of candidates) {
      if (await exists(dir)) return dir;
    }
    return candidates[candidates.length - 1] ?? null;
  }

  // Arc's sidebar file sits next to its User Data folder; null when absent.
  async function arcSidebarFile() {
    const dir = await arcUserDataDir();
    if (!dir) return null;
    const file = core.arcSidebarBeside(dir);
    return file && await exists(file) ? file : null;
  }

  // The "Spaces and pinned tabs" row and the row it replaces exclude each
  // other (core.linkSpacesRows): Arc's bookmarks are its sidebar, Zen's open
  // tabs are the tabs of its spaces. Ticked together, the other step is
  // skipped, as the same tabs would come in twice. The spaces start ticked.
  function spacesRowsExclusive(source, profile, box, refresh) {
    const rows = {};
    for (const input of box.querySelectorAll("input[value]")) rows[input.value] = input;
    core.linkSpacesRows(source.key, profile.kinds, rows, refresh);
  }

  // ------------------------------------------------- the default browser

  // The browser Windows opens web links with (its https handler), read from
  // the registry; "" elsewhere or when it cannot be read. Newer Windows 11
  // builds keep the choice under UserChoiceLatest.
  function defaultBrowserKey() {
    // Tests name the default themselves: a runner's own browser is not one
    // of the planted ones.
    const forced = Services.prefs.getStringPref("hune.import.defaultBrowser", "");
    if (forced) return forced;
    if (OS !== "WINNT") return "";
    const read = (root, path, name) => {
      const key = Cc["@mozilla.org/windows-registry-key;1"].createInstance(Ci.nsIWindowsRegKey);
      try {
        key.open(root, path, Ci.nsIWindowsRegKey.ACCESS_READ);
        return key.hasValue(name) ? key.readStringValue(name) : "";
      } catch (_) {
        return "";
      } finally {
        try {
          key.close();
        } catch (_) { /* not open */ }
      }
    };
    const HKCU = Ci.nsIWindowsRegKey.ROOT_KEY_CURRENT_USER;
    const HKCR = Ci.nsIWindowsRegKey.ROOT_KEY_CLASSES_ROOT;
    const base = "Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\";
    try {
      const progId = read(HKCU, base + "UserChoiceLatest", "ProgId") ||
        read(HKCU, base + "UserChoice", "ProgId");
      if (!progId) return "";
      const aumid = /^AppX/i.test(progId) ? read(HKCR, `${progId}\\Application`, "AppUserModelID") : "";
      return core.browserKeyOfProgId(progId, aumid);
    } catch (_) {
      return "";
    }
  }

  // When a Chromium profile was last used: the newest date of the files a
  // visit or a bookmark changes (dates only); null when its folder is unknown.
  async function chromiumUsed(key, profileId) {
    try {
      const dir = await chromiumProfileDir(key, profileId);
      if (!dir) return null;
      const dates = await Promise.all(
        ["History", "Bookmarks", "Cookies", "Network/Cookies", "Preferences"].map((f) => mtime(join(dir, f))),
      );
      return Math.max(0, ...dates);
    } catch (_) {
      return null;
    }
  }

  // Every browser found, the default and the recently used first, the
  // others behind "Show all browsers" (core.rankSources).
  async function rankedSources() {
    const [gecko, chromium] = await Promise.all([geckoSources(), chromiumSources()]);
    return core.rankSources([...gecko, ...chromium], { defaultKey: defaultBrowserKey() });
  }

  // Arc's spaces, pinned tabs and Favorites become Hune's spaces and pinned
  // tabs; what an earlier import already brought is not brought again. A tab
  // is only marked as brought once it was really opened, and what is kept
  // about it is a digest, never its address.
  // The salt of the digests: made once per profile, kept in a pref of its
  // own, never logged.
  function arcSalt() {
    let salt = Services.prefs.getStringPref(ARC_SALT_PREF, "");
    if (!/^[0-9a-f]{32}$/.test(salt)) {
      salt = core.newArcSalt();
      Services.prefs.setStringPref(ARC_SALT_PREF, salt);
      // Digests made with another salt would never match: start the list over.
      Services.prefs.setStringPref(ARC_SEEN_PREF, "[]");
    }
    return salt;
  }

  async function arcPlan(profileId, seenText, salt) {
    const file = await arcSidebarFile();
    if (!file) throw new Error("no sidebar file");
    const { size } = await IOUtils.stat(file);
    if (size > core.ARC_SIDEBAR_MAX_BYTES) throw new Error("sidebar file too large");
    return core.arcImportPlan(await IOUtils.readJSON(file), profileId, seenText, salt);
  }

  // Whether Arc's sidebar holds spaces for this profile: without any, the
  // spaces row is not offered and the bookmarks row stays as it is.
  async function arcHasSpaces(profileId) {
    try {
      return (await arcPlan(profileId, "[]", "")).spaces.length > 0;
    } catch (_) {
      return false;
    }
  }

  // Returns the number of tabs brought, or null when the sidebar holds no
  // space for this profile (the caller falls back to the bookmarks).
  async function importArcSpaces(profileId) {
    const { spaces, tabs } = await arcPlan(
      profileId,
      Services.prefs.getStringPref(ARC_SEEN_PREF, "[]"),
      arcSalt(),
    );
    if (!spaces.length) return null;
    firstRun.setupSpaces(spaces, tabs, { append: true, seenPref: ARC_SEEN_PREF });
    return tabs.length;
  }

  // The folder of a Chromium profile, or null for a browser not listed.
  async function chromiumProfileDir(key, profileId) {
    const entry = CHROMIUM_EXT_DATA[key];
    if (!entry) return null;
    const platform = OS === "WINNT" ? "win" : OS === "Darwin" ? "mac" : "linux";
    if (!entry[platform]) return null;
    let base;
    const linuxDir = await chromiumLinuxDir(key);
    if (key === "arc" && OS === "WINNT") {
      base = await arcUserDataDir();
      if (!base) return null;
    } else if (linuxDir) {
      base = linuxDir;
    } else {
      const root = OS === "WINNT"
        ? Services.dirsvc.get(entry.roaming ? ROAMING_KEY : "LocalAppData", Ci.nsIFile).path
        : OS === "Darwin"
        ? baseDir()
        : PathUtils.join(baseDir(), ".config");
      base = join(root, entry[platform]);
    }
    return entry.flat ? base : PathUtils.join(base, profileId || "Default");
  }

  // The session files of a Chromium profile, newest first (names only, no
  // content): `Sessions/Session_*` in clear, `Sessions_Encrypted/Session_*`
  // encrypted with the system's keys; `Tabs_` and `Apps_` are never listed
  // (core.newestSessionFiles). Arc's tabs are its sidebar (the spaces row).
  async function chromiumSessionFiles(key, profileId) {
    if (key === "arc") return [];
    const dir = await chromiumProfileDir(key, profileId);
    if (!dir) return [];
    const names = async (sub, encrypted) => {
      try {
        return (await IOUtils.getChildren(PathUtils.join(dir, sub)))
          .map((p) => ({ name: PathUtils.filename(p), dir: PathUtils.join(dir, sub), encrypted }));
      } catch (_) {
        return [];
      }
    };
    const all = [...await names("Sessions", false), ...await names("Sessions_Encrypted", true)];
    return core.newestSessionFiles(all).slice(0, core.SNSS_MAX_FILES);
  }

  // The open tabs of a Chromium profile ({ status, tabs }, core
  // chromiumSessionTabs), read from copies of its session files in a
  // temporary folder removed after; no address or title is logged.
  async function chromiumSessionRead(key, profileId) {
    const vivaldi = key === "vivaldi";
    const files = await chromiumSessionFiles(key, profileId);
    // A file past SNSS_MAX_BYTES is not even copied.
    const clear = [];
    for (const f of files) {
      if (f.encrypted) continue;
      try {
        if ((await IOUtils.stat(PathUtils.join(f.dir, f.name))).size <= core.SNSS_MAX_BYTES) clear.push(f);
      } catch (_) { /* gone since it was listed */ }
    }
    if (!clear.length) {
      return core.chromiumSessionTabs(files.map((f) => (f.encrypted ? { encrypted: true } : { bytes: null })), MAX_TABS);
    }
    return withCopies(clear[0].dir, clear.map((f) => f.name), async (tmp) => {
      const read = [];
      for (const f of files) {
        if (f.encrypted) {
          read.push({ encrypted: true });
          continue;
        }
        let bytes = null;
        if (clear.includes(f)) {
          try {
            bytes = await IOUtils.read(PathUtils.join(tmp, f.name));
          } catch (_) { /* not copied: the next file is tried */ }
        }
        read.push({ bytes });
      }
      return core.chromiumSessionTabs(read, MAX_TABS, vivaldi);
    });
  }

  // Vivaldi's workspaces (core.vivaldiWorkspaces); none for another browser.
  async function vivaldiWorkspacesOf(key, profileId) {
    if (key !== "vivaldi") return [];
    try {
      const dir = await chromiumProfileDir(key, profileId);
      return core.vivaldiWorkspaces(await IOUtils.readJSON(PathUtils.join(dir, "Preferences")));
    } catch (_) {
      return [];
    }
  }

  // Opera's bookmarks the migrator does not read (core.operaBookmarks), from
  // its Bookmarks file; none for another browser.
  async function chromiumOperaBookmarks(key, profileId) {
    if (!core.OPERA_KEYS.includes(key)) return [];
    try {
      const dir = await chromiumProfileDir(key, profileId);
      if (!dir) return [];
      const { PlacesUtils } = load("resource://gre/modules/PlacesUtils.sys.mjs");
      const json = await IOUtils.readJSON(PathUtils.join(dir, "Bookmarks"));
      return core.operaBookmarks(json, PlacesUtils.bookmarks.TYPE_FOLDER);
    } catch (_) {
      return [];
    }
  }

  // A History in WAL mode keeps its latest visits in History-wal, which
  // Firefox's migrator never reads (it opens the file without locks, and the
  // file alone lacks them, #76). Such a profile is read from a copy of both
  // files, as a Firefox one is.
  async function chromiumWalHistory(key, profileId) {
    try {
      const dir = await chromiumProfileDir(key, profileId);
      if (!dir) return false;
      const wal = PathUtils.join(dir, "History-wal");
      return (await exists(wal)) && (await IOUtils.stat(wal)).size > 0;
    } catch (_) {
      return false;
    }
  }

  // Chromium times count microseconds from 1601; Places' from 1970.
  const CHROMIUM_EPOCH_US = "11644473600000000";

  async function chromiumHistory(key, profileId, days, onProgress) {
    const dir = await chromiumProfileDir(key, profileId);
    if (!dir) throw new Error("no profile folder");
    const { ChromeMigrationUtils } = load(
      "moz-src:///browser/components/migration/ChromeMigrationUtils.sys.mjs",
    );
    const { PlacesUtils } = load("resource://gre/modules/PlacesUtils.sys.mjs");
    const T = PlacesUtils.history.TRANSITIONS;
    return await withCopies(dir, ["History"], async (tmp) => {
      const db = await openCopy(PathUtils.join(tmp, "History"));
      try {
        return await core.importHistory({
          days,
          transitions: { all: T, link: T.LINK },
          fetchRows: async (since, after, limit) => {
            const rows = await db.execute(
              `SELECT v.id, u.url, u.title, v.transition,
                      v.visit_time - ${CHROMIUM_EPOCH_US} AS visit_date
                 FROM visits v JOIN urls u ON u.id = v.url
                WHERE u.hidden = 0 AND (v.transition & 255) != 3
                  AND visit_date > :since
                  AND (visit_date < :date OR (visit_date = :date AND v.id < :id))
                ORDER BY visit_date DESC, v.id DESC LIMIT :limit`,
              { since, date: after.date, id: after.id, limit },
            );
            return rows.map((r) => ({
              url: r.getResultByName("url"),
              title: r.getResultByName("title"),
              id: r.getResultByName("id"),
              date: r.getResultByName("visit_date"),
              type: ChromeMigrationUtils.chromeTransitionToPlaces(r.getResultByName("transition"), 0),
            }));
          },
          insertMany: (pages) => PlacesUtils.history.insertMany(pages),
          insert: (page) => PlacesUtils.history.insert(page),
          yieldNow: () => new Promise((r) => setTimeout(r, 0)),
          onProgress,
        });
      } finally {
        await db.close();
      }
    });
  }

  async function chromiumExtensionList(key, profileId) {
    try {
      const profileDir = await chromiumProfileDir(key, profileId);
      if (!profileDir) return [];
      const dir = PathUtils.join(profileDir, "Extensions");
      const out = [];
      for (const ext of (await IOUtils.getChildren(dir)).slice(0, 300)) {
        try {
          const versions = (await IOUtils.getChildren(ext)).sort();
          const vdir = versions[versions.length - 1];
          if (!vdir) continue;
          const manifest = await IOUtils.readJSON(PathUtils.join(vdir, "manifest.json"));
          let messages = null;
          if (/^__MSG_/.test(manifest?.name ?? "")) {
            for (const lang of [manifest.default_locale, "en", "en_US"]) {
              if (!lang) continue;
              try {
                messages = await IOUtils.readJSON(
                  PathUtils.join(vdir, "_locales", lang, "messages.json"),
                );
                break;
              } catch (_) { /* next language */ }
            }
          }
          const e = core.chromiumExtension(PathUtils.filename(ext), manifest, messages);
          if (e) out.push({ ...e, dir: vdir });
        } catch (_) { /* an unreadable extension is left out */ }
      }
      return out;
    } catch (_) {
      return [];
    }
  }

  async function chromiumSources() {
    const out = [];
    let MigrationUtils;
    try {
      ({ MigrationUtils } = load(MIGRATION));
    } catch (e) {
      console.error("[HuneImport] migration", e);
      return out;
    }
    for (const key of MigrationUtils.availableMigratorKeys) {
      if (!(key in CHROMIUM_NAMES)) continue;
      try {
        const dir = await chromiumLinuxDir(key);
        const migrator = dir
          ? await chromiumLinuxMigrator(key, dir)
          : await MigrationUtils.getMigrator(key);
        if (!migrator) continue;
        const raw = (await migrator.getSourceProfiles()) ?? [null];
        const profiles = [];
        for (const p of raw) {
          const bits = await migrator.getMigrateData(p ?? "");
          let kinds = chromiumTypes(MigrationUtils, bits);
          if (!kinds.includes("history") && await chromiumWalHistory(key, p?.id)) kinds.push("history");
          if (!kinds.includes("bookmarks") && (await chromiumOperaBookmarks(key, p?.id)).length) {
            kinds.push("bookmarks");
          }
          const sidebar = key === "arc" ? await arcSidebarFile() : null;
          if (sidebar && await arcHasSpaces(p?.id)) kinds.push("spaces");
          // Offered when a session file is there, encrypted or not: the row
          // then says what came in, or why nothing could.
          if ((await chromiumSessionFiles(key, p?.id)).length) {
            kinds.push("tabs");
            if ((await vivaldiWorkspacesOf(key, p?.id)).length) kinds.push("spaces");
          }
          // No date for a browser whose folder is unknown: it stays shown.
          const dated = await chromiumUsed(key, p?.id);
          const used = dated === null && !sidebar
            ? undefined
            : Math.max(dated ?? 0, sidebar ? await mtime(sidebar) : 0);
          // Sign-ins: Windows only, where the key that opens them is the
          // user's (chromiumKey).
          const profileDir = OS === "WINNT" ? await chromiumProfileDir(key, p?.id) : null;
          if (profileDir && await chromiumCookieFile(profileDir)) kinds.push("cookies");
          // Passwords: through the browser's own CSV export, never the
          // migrator (Chrome 127+ app-bound encryption, keyrings).
          if (!kinds.includes("passwords")) kinds.push("passwords");
          kinds = KINDS.map(([k]) => k).filter((k) => kinds.includes(k));
          const chromiumExtensions = await chromiumExtensionList(key, p?.id);
          if (!kinds.length && !chromiumExtensions.length) continue;
          profiles.push({
            chromiumExtensions,
            extensionNames: core.uniqueNames(chromiumExtensions.map((e) => e.name)),
            id: p?.id ?? "",
            name: p?.name ?? "",
            raw: p ?? "",
            used,
            kinds,
            csvPasswords: true,
          });
        }
        if (!profiles.length) continue;
        out.push({
          family: key === "safari" ? "safari" : "chromium",
          key,
          name: CHROMIUM_NAMES[key],
          migrator,
          profiles,
        });
      } catch (e) {
        console.error("[HuneImport] source", key, e);
      }
    }
    return out;
  }

  // ---------------------------------------------------------- Gecko

  const GECKO = [
    {
      key: "firefox",
      name: "Firefox",
      win: ["Mozilla/Firefox"],
      mac: ["Firefox"],
      linux: [
        ".mozilla/firefox",
        ".config/mozilla/firefox",
        "snap/firefox/common/.mozilla/firefox",
        ".var/app/org.mozilla.firefox/.mozilla/firefox",
        ".var/app/org.mozilla.firefox/config/mozilla/firefox",
      ],
    },
    {
      key: "librewolf",
      name: "LibreWolf",
      win: ["librewolf"],
      mac: ["librewolf"],
      linux: [".librewolf", ".var/app/io.gitlab.librewolf-community/.librewolf"],
    },
    {
      key: "zen",
      name: "Zen",
      win: ["zen"],
      mac: ["zen"],
      linux: [".zen", ".var/app/app.zen_browser.zen/.zen"],
    },
    {
      key: "waterfox",
      name: "Waterfox",
      win: ["Waterfox"],
      mac: ["Waterfox"],
      linux: [".waterfox", ".var/app/net.waterfox.waterfox/.waterfox"],
    },
  ];

  function baseDir() {
    if (OS === "WINNT") return Services.dirsvc.get("AppData", Ci.nsIFile).path;
    const home = Services.dirsvc.get("Home", Ci.nsIFile).path;
    if (OS === "Darwin") return PathUtils.join(home, "Library", "Application Support");
    return home;
  }

  // Firefox from the Microsoft Store keeps its profiles in its package
  // folder: %LOCALAPPDATA%\Packages\Mozilla.Firefox_<id>\LocalCache\
  // Roaming\Mozilla\Firefox.
  async function storeFirefoxRoots() {
    try {
      const local = Services.dirsvc.get("LocalAppData", Ci.nsIFile).path;
      const packages = PathUtils.join(local, "Packages");
      const out = [];
      for (const dir of await IOUtils.getChildren(packages)) {
        if (!/^Mozilla\.Firefox/i.test(PathUtils.filename(dir))) continue;
        out.push(PathUtils.join(dir, "LocalCache", "Roaming", "Mozilla", "Firefox"));
      }
      return out;
    } catch (_) {
      return [];
    }
  }

  function join(base, rel) {
    return PathUtils.join(base, ...rel.split("/"));
  }

  /** profiles.ini as a list of sections: [{name, values}]. */
  function parseIni(text) {
    const sections = [];
    let current = null;
    for (const line of text.split(/\r?\n/)) {
      const s = line.trim();
      if (!s || s.startsWith(";") || s.startsWith("#")) continue;
      const head = /^\[(.+)\]$/.exec(s);
      if (head) {
        current = { name: head[1], values: {} };
        sections.push(current);
      } else if (current) {
        const eq = s.indexOf("=");
        if (eq > 0) current.values[s.slice(0, eq).trim()] = s.slice(eq + 1).trim();
      }
    }
    return sections;
  }

  async function exists(path) {
    try {
      return await IOUtils.exists(path);
    } catch (_) {
      return false;
    }
  }

  async function mtime(path) {
    try {
      return (await IOUtils.stat(path)).lastModified ?? 0;
    } catch (_) {
      return 0;
    }
  }

  // recovery.jsonlz4 while the browser runs, sessionstore.jsonlz4 once it
  // has closed cleanly, previous.jsonlz4 the session before; Zen also keeps
  // its tabs in zen-sessions.jsonlz4 (HuneFirstRun.tabsFromSessions).
  const FIREFOX_SESSIONS = [
    ["sessionstore-backups", "recovery.jsonlz4"],
    ["sessionstore.jsonlz4"],
    ["sessionstore-backups", "previous.jsonlz4"],
  ];
  const ZEN_SESSIONS = ["zen-sessions.jsonlz4"];

  /** The session files a profile has: { firefox: [paths], zen: path | null }. */
  async function sessionFiles(dir) {
    const firefox = [];
    for (const parts of FIREFOX_SESSIONS) {
      const p = PathUtils.join(dir, ...parts);
      if (await exists(p)) firefox.push(p);
    }
    const zen = PathUtils.join(dir, ...ZEN_SESSIONS);
    const files = { firefox, zen: await exists(zen) ? zen : null };
    return firefox.length || files.zen ? files : null;
  }

  // The extensions the user installed in a Firefox-family profile,
  // disabled ones included (offered unticked).
  async function geckoExtensions(dir) {
    try {
      return core.firefoxExtensionList(await IOUtils.readUTF8(PathUtils.join(dir, "extensions.json")));
    } catch (_) {
      return [];
    }
  }

  async function geckoSources() {
    const out = [];
    const own = PathUtils.profileDir;
    const platform = OS === "WINNT" ? "win" : OS === "Darwin" ? "mac" : "linux";
    const base = baseDir();
    const storeRoots = OS === "WINNT" ? await storeFirefoxRoots() : [];
    for (const browser of GECKO) {
      const profiles = [];
      const seen = new Set();
      const roots = browser[platform].map((rel) => join(base, rel));
      if (browser.key === "firefox") roots.push(...storeRoots);
      for (const root of roots) {
        const ini = PathUtils.join(root, "profiles.ini");
        if (!(await exists(ini))) continue;
        let sections;
        try {
          sections = parseIni(await IOUtils.readUTF8(ini));
        } catch (_) {
          continue;
        }
        for (const s of sections) {
          if (!/^Profile\d+$/.test(s.name) || !s.values.Path) continue;
          const relative = s.values.IsRelative !== "0";
          const dir = relative ? join(root, s.values.Path) : s.values.Path;
          if (dir === own || seen.has(dir)) continue;
          seen.add(dir);
          const places = PathUtils.join(dir, "places.sqlite");
          if (!(await exists(places))) continue;
          const kinds = ["bookmarks", "history"];
          const session = await sessionFiles(dir);
          if (session) kinds.push("tabs");
          // Zen's spaces live in its own session file, or, in a Zen older
          // than that file, in places.sqlite (zen_workspaces); read at import
          // time (spacesFromSessions), the open tabs row stands in if neither
          // has any.
          if (browser.key === "zen" && session) kinds.push("spaces");
          if (await exists(PathUtils.join(dir, "cookies.sqlite"))) kinds.push("cookies");
          if (
            await exists(PathUtils.join(dir, "logins.json")) ||
            await exists(PathUtils.join(dir, "logins.db"))
          ) kinds.push("passwords");
          profiles.push({
            id: dir,
            name: s.values.Name ?? PathUtils.filename(dir),
            dir,
            session,
            // The newest date of the files browsing changes (dates only).
            used: Math.max(
              await mtime(places),
              await mtime(places + "-wal"),
              ...(await Promise.all([...(session?.firefox ?? []), session?.zen].filter(Boolean).map(mtime))),
            ),
            kinds: KINDS.map(([k]) => k).filter((k) => kinds.includes(k)),
            extensions: await geckoExtensions(dir),
            csvPasswords: true,
          });
        }
      }
      if (!profiles.length) continue;
      // The profile used last first.
      profiles.sort((a, b) => b.used - a.used);
      out.push({ family: "gecko", key: browser.key, name: browser.name, profiles });
    }
    return out;
  }

  const TMP_PREFIX = "hune-import-";

  // Removes a copy folder; on Windows a file can stay locked a moment
  // (antivirus, a closing handle), so it tries again once.
  async function removeCopies(tmp) {
    for (let i = 0; i < 2; i++) {
      try {
        await IOUtils.remove(tmp, { recursive: true, ignoreAbsent: true });
        return;
      } catch (_) {
        await new Promise((r) => setTimeout(r, 1500));
      }
    }
    console.error("[HuneImport] a temporary copy could not be removed yet");
  }

  // Copies left by an import that was cut short (the browser closed or
  // crashed mid-way) hold cookies: remove them. Only copies older than an
  // hour: a younger one may belong to an import still running in another
  // page (welcome and settings both draw the importer).
  const SWEEP_AGE_MS = 60 * 60 * 1000;
  async function sweepCopies() {
    try {
      for (const path of await IOUtils.getChildren(PathUtils.tempDir)) {
        if (!PathUtils.filename(path).startsWith(TMP_PREFIX)) continue;
        const { lastModified } = await IOUtils.stat(path);
        if (Date.now() - lastModified > SWEEP_AGE_MS) await removeCopies(path);
      }
    } catch (_) { /* nothing to sweep */ }
  }

  // Copies of the files to read, in a folder of their own, removed after.
  // A file that cannot be copied (the browser holds it, the disk is full)
  // is left out: the steps that need it say so, the others go on.
  async function withCopies(dir, names, fn) {
    const tmp = PathUtils.join(
      PathUtils.tempDir,
      `${TMP_PREFIX}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    );
    await IOUtils.makeDirectory(tmp, { permissions: 0o700 });
    try {
      for (const name of names) {
        try {
          for (const suffix of ["", "-wal"]) {
            const src = PathUtils.join(dir, name + suffix);
            if (await exists(src)) {
              await IOUtils.copy(src, PathUtils.join(tmp, name + suffix));
            }
          }
        } catch (_) {
          await IOUtils.remove(PathUtils.join(tmp, name), { ignoreAbsent: true }).catch(() => {});
        }
      }
      return await fn(tmp);
    } finally {
      await removeCopies(tmp);
    }
  }

  async function openCopy(path) {
    const { Sqlite } = load("resource://gre/modules/Sqlite.sys.mjs");
    return Sqlite.openConnection({ path, readOnly: true });
  }

  async function bookmarkedUrls() {
    const { PlacesUtils } = load("resource://gre/modules/PlacesUtils.sys.mjs");
    const db = await PlacesUtils.promiseDBConnection();
    const rows = await db.execute(
      `SELECT h.url FROM moz_bookmarks b JOIN moz_places h ON h.id = b.fk`,
    );
    return new Set(rows.map((r) => r.getResultByName("url")));
  }

  // Bookmarks: the toolbar goes to Hune's bookmarks bar, the menu and
  // "other bookmarks" to the same places, each in a folder named after the
  // browser when Hune already has bookmarks there. Addresses Hune had before
  // are skipped, so importing twice does not double anything
  // (core.geckoBookmarkTree).
  async function geckoBookmarks(db, browserName) {
    const { PlacesUtils } = load("resource://gre/modules/PlacesUtils.sys.mjs");
    const B = PlacesUtils.bookmarks;
    // lastModified helps tell Firefox's default bookmarks from the user's
    // (core.isFirefoxDefaultBookmark); a profile without it is read
    // without it.
    const select = (modified) =>
      db.execute(
        `SELECT b.id, b.type, b.parent, b.position, b.title, b.guid,
                b.dateAdded, ${modified ? "b.lastModified" : "NULL"} AS modified, h.url
           FROM moz_bookmarks b LEFT JOIN moz_places h ON h.id = b.fk
          ORDER BY b.parent, b.position`,
      );
    const rows = await select(true).catch(() => select(false));
    const nodes = rows.map((r) => ({
      id: r.getResultByName("id"),
      type: r.getResultByName("type"),
      parent: r.getResultByName("parent"),
      title: r.getResultByName("title") ?? "",
      guid: r.getResultByName("guid"),
      added: r.getResultByName("dateAdded"),
      modified: r.getResultByName("modified"),
      url: r.getResultByName("url"),
    }));
    const { roots, count } = core.geckoBookmarkTree(nodes, await bookmarkedUrls(), {
      bookmark: B.TYPE_BOOKMARK,
      folder: B.TYPE_FOLDER,
    });
    const TARGET = {
      toolbar_____: B.toolbarGuid,
      menu________: B.menuGuid,
      unfiled_____: B.unfiledGuid,
    };
    const fromName = fmt("From {name}", { name: browserName });
    for (const [sourceGuid, kids] of roots) {
      const targetGuid = TARGET[sourceGuid];
      const existing = await PlacesUtils.promiseBookmarksTree(targetGuid);
      const empty = !(existing?.children?.length);
      await B.insertTree({
        guid: targetGuid,
        children: empty
          ? kids
          : [{ type: B.TYPE_FOLDER, title: fromName, children: kids }],
      });
    }
    return count;
  }

  async function geckoHistory(db, days, onProgress) {
    const { PlacesUtils } = load("resource://gre/modules/PlacesUtils.sys.mjs");
    const T = PlacesUtils.history.TRANSITIONS;
    return core.importHistory({
      days,
      transitions: { all: T, link: T.LINK },
      fetchRows: async (since, after, limit) => {
        const rows = await db.execute(
          `SELECT v.id, h.url, h.title, v.visit_date, v.visit_type
             FROM moz_historyvisits v JOIN moz_places h ON h.id = v.place_id
            WHERE v.visit_date > :since
              AND (v.visit_date < :date OR (v.visit_date = :date AND v.id < :id))
            ORDER BY v.visit_date DESC, v.id DESC LIMIT :limit`,
          { since, date: after.date, id: after.id, limit },
        );
        return rows.map((r) => ({
          url: r.getResultByName("url"),
          title: r.getResultByName("title"),
          id: r.getResultByName("id"),
          date: r.getResultByName("visit_date"),
          type: r.getResultByName("visit_type"),
        }));
      },
      insertMany: (pages) => PlacesUtils.history.insertMany(pages),
      insert: (page) => PlacesUtils.history.insert(page),
      // The page's timer: a system module has no setTimeout of its own.
      yieldNow: () => new Promise((r) => setTimeout(r, 0)),
      onProgress,
    });
  }

  // A column of a row, or `fallback` in a profile whose table has none.
  function col(r, name, fallback = null) {
    try {
      return r.getResultByName(name) ?? fallback;
    } catch (_) {
      return fallback;
    }
  }

  function storedJarOf(suffix) {
    try {
      return core.storedJar(ChromeUtils.CreateOriginAttributesFromOriginSuffix(suffix || ""));
    } catch (_) {
      return null;
    }
  }

  function siteOf(host) {
    const h = String(host ?? "").replace(/^\./, "");
    try {
      return Services.eTLD.getBaseDomainFromHost(h);
    } catch (_) {
      return h;
    }
  }

  // Cookies into Hune's default container, or `jar`; partitioned ones in
  // their partition; one Hune already has stays as it is, newer than the
  // profile's. Returns how many the cookie service took.
  function addCookies(list, jar = 0) {
    let count = 0;
    for (const c of list) {
      const oa = {
        ...(jar ? { userContextId: jar } : {}),
        ...(c.partitionKey ? { partitionKey: c.partitionKey } : {}),
      };
      try {
        if (Services.cookies.cookieExists(c.host, c.path, c.name, oa)) continue;
        const cv = Services.cookies.add(
          c.host, c.path, c.name, c.value, c.secure, c.httpOnly, c.session,
          c.expiry, oa, c.sameSite, c.schemeMap, !!c.partitioned,
        );
        if (!cv || cv.result === undefined || cv.result === Ci.nsICookieValidation.eOK) {
          count++;
        }
      } catch (_) {
        // A cookie the service refuses (bad host, too big) is skipped;
        // its value is never logged.
      }
    }
    return count;
  }

  // A Zen older than zen-sessions.jsonlz4 kept its spaces in places.sqlite
  // (the table Zen's own ZenSessionManager migrates from, in the order it
  // reads them): [{ uuid, name, position }], [] when there is no such table.
  async function zenPlacesSpaces(db) {
    try {
      const rows = await db.execute("SELECT * FROM zen_workspaces ORDER BY created_at ASC");
      return rows.map((r) => {
        let position = null;
        try {
          position = r.getResultByName("position");
        } catch (_) { /* a Zen before positions: the table's order */ }
        return { uuid: r.getResultByName("uuid"), name: r.getResultByName("name"), position };
      });
    } catch (_) {
      return [];
    }
  }

  // The sign-ins of a profile (#174), with the "Cookies" row: cookies of
  // every container and partitioned ones (cookies.sqlite), session cookies
  // (kept by the newest session file, as the browser restores them), local
  // storage (storage/default/*/ls) and the permissions and site use that keep
  // a sign-in working (permissions.sqlite, BOUNCE_DB). Containers come into
  // the default one, one container per site (core.chooseJars); a container
  // with a second account of a site also comes in whole, for a space with its
  // own cookies (#332).
  // Values are never logged; the copies are in `tmp`, removed after. `db` is
  // the copy of cookies.sqlite, closed here. Returns the cookies brought in
  // and those containers.
  async function geckoSignins(db, tmp, source, profile) {
    const now = Date.now();
    // Expiry is in seconds in older profiles, milliseconds in newer ones;
    // Hune's cookie service takes milliseconds from Firefox 141 on.
    const msService = Services.vc.compare(Services.appinfo.platformVersion, "141") >= 0;
    const cookies = [];
    try {
      for (const r of await db.execute("SELECT * FROM moz_cookies")) {
        const j = storedJarOf(col(r, "originAttributes", ""));
        if (!j) continue;
        const raw = Number(col(r, "expiry", 0));
        const ms = raw > 1e11 ? raw : raw * 1000;
        if (ms <= now) continue;
        cookies.push({
          host: col(r, "host"),
          path: col(r, "path"),
          name: col(r, "name"),
          value: col(r, "value"),
          secure: !!col(r, "isSecure"),
          httpOnly: !!col(r, "isHttpOnly"),
          session: false,
          expiry: msService ? ms : Math.floor(ms / 1000),
          sameSite: col(r, "sameSite", Ci.nsICookie.SAMESITE_NONE),
          schemeMap: col(r, "schemeMap", Ci.nsICookie.SCHEME_HTTPS),
          partitioned: !!j.partitionKey || !!col(r, "isPartitionedAttributeSet", 0),
          ...j,
          last: core.toMs(col(r, "lastAccessed", 0)),
        });
      }
    } finally {
      await db.close();
    }
    const files = await sessionFiles(profile.dir) ?? profile.session;
    let newest = null;
    for (const p of files?.firefox ?? []) {
      const s = await IOUtils.readJSON(p, { decompress: true }).catch(() => null);
      if (Array.isArray(s?.cookies) && (!newest || (s.session?.lastUpdate ?? 0) > (newest.session?.lastUpdate ?? 0))) {
        newest = s;
      }
    }
    for (const c of newest?.cookies ?? []) {
      const j = core.storedJar(c?.originAttributes ?? {});
      if (!j || typeof c.host !== "string") continue;
      const raw = Number(c.expiry);
      cookies.push({
        host: c.host,
        path: c.path || "",
        name: c.name || "",
        value: String(c.value ?? ""),
        secure: !!c.secure,
        httpOnly: !!c.httponly,
        session: true,
        expiry: Number.isFinite(raw) && raw > 0 ? raw : Number.MAX_SAFE_INTEGER,
        sameSite: c.sameSite ?? Ci.nsICookie.SAMESITE_NONE,
        schemeMap: c.schemeMap || Ci.nsICookie.SCHEME_HTTPS,
        partitioned: !!c.isPartitioned || !!j.partitionKey,
        ...j,
        last: newest.session?.lastUpdate ?? 0,
      });
    }
    newest = null;
    const stores = [];
    const storageDir = PathUtils.join(profile.dir, "storage", "default");
    for (const dir of await IOUtils.getChildren(storageDir).catch(() => [])) {
      const where = core.storageOrigin(PathUtils.filename(dir));
      const data = PathUtils.join(dir, "ls", "data.sqlite");
      if (!where || !(await exists(data))) continue;
      // An embed's (partitioned) storage stays behind: the empty document
      // that writes it below is a top-level one.
      const j = storedJarOf(where.suffix);
      if (!j || j.partitionKey) continue;
      stores.push({ ...where, ...j, data, site: siteOf(new URL(where.origin).hostname), last: await mtime(data) });
    }
    const entries = [
      ...cookies.map((c) => ({
        site: siteOf(c.host),
        jar: c.jar,
        partitioned: c.partitioned,
        last: c.last,
        httpOnly: c.httpOnly,
      })),
      ...stores.map((s) => ({ site: s.site, jar: s.jar, last: s.last, storage: true })),
    ];
    const chosen = core.chooseJars(entries);
    // Without them, the sign-ins of the default container still come in.
    const containers = await containersFor(source, profile, core.secondJars(entries, chosen)).catch((e) => {
      console.error("[HuneImport] containers", e?.name ?? "error");
      return [];
    });
    // Where an entry of `site` in a container of the profile goes.
    const homes = (site, from) => [
      ...(core.jarKept(chosen, site, from) ? [0] : []),
      ...containers.filter((c) => c.from === from).map((c) => c.jar),
    ];
    let count = 0;
    for (const jar of [0, ...containers.map((c) => c.jar)]) {
      count += addCookies(cookies.filter((c) => homes(siteOf(c.host), c.jar).includes(jar)), jar);
    }
    cookies.length = 0;
    for (const [i, s] of stores.entries()) {
      const jars = homes(s.site, s.jar);
      if (!jars.length) continue;
      try {
        await localStorageInto(s, PathUtils.join(tmp, `ls-${i}.sqlite`), jars);
      } catch (e) {
        console.error("[HuneImport] local storage", e?.name ?? "error");
      }
    }
    try {
      await permissionsInto(PathUtils.join(tmp, "permissions.sqlite"), homes, now);
    } catch (e) {
      console.error("[HuneImport] permissions", e?.name ?? "error");
    }
    try {
      const sites = new Set(entries.filter((e) => !e.partitioned).map((e) => e.site));
      await activationsInto(PathUtils.join(tmp, BOUNCE_DB), homes, sites, now);
    } catch (e) {
      console.error("[HuneImport] sites in use", e?.name ?? "error");
    }
    return { count, containers };
  }

  // Hune's container for each of these containers of the profile: made now,
  // or the one an earlier import of the same profile made (kept in a pref:
  // the profile's folder name and two numbers, nothing of its content).
  // [{ from, jar, name }]; none with spaces turned off, nobody would see it.
  const CONTAINERS_PREF = "hune.import.containers";
  async function containersFor(source, profile, jars) {
    if (!jars.length || !Services.prefs.getBoolPref("hune.workspaces.enabled", true)) return [];
    const { ContextualIdentityService: ids } = load(
      "moz-src:///toolkit/components/contextualidentity/ContextualIdentityService.sys.mjs",
    );
    const stored = await IOUtils.readJSON(PathUtils.join(profile.dir, "containers.json")).catch(() => null);
    const known = JSON.parse(Services.prefs.getStringPref(CONTAINERS_PREF, "{}"));
    const out = [];
    for (const from of jars) {
      const name = core.containerName(stored?.identities ?? [], from, (id) => ids.getUserContextLabel(id)) ||
        source.name;
      const key = `${source.key}/${PathUtils.filename(profile.dir)}/${from}`;
      if (!ids.getPublicIdentityFromId(known[key])) {
        known[key] = ids.create(name, "fingerprint", "orange").userContextId;
      }
      out.push({ from, jar: known[key], name });
    }
    Services.prefs.setBoolPref("privacy.userContext.enabled", true);
    Services.prefs.setStringPref(CONTAINERS_PREF, JSON.stringify(known));
    return out;
  }

  // One origin's local storage, read from a copy of its data.sqlite, written
  // through Hune's storage service into each of `jars`.
  async function localStorageInto(store, copy, jars) {
    for (const suffix of ["", "-wal"]) {
      if (await exists(store.data + suffix)) await IOUtils.copy(store.data + suffix, copy + suffix);
    }
    const db = await openCopy(copy);
    let rows;
    try {
      rows = await db.execute("SELECT * FROM data");
    } finally {
      await db.close();
    }
    // Read once for every jar: reading wipes the bytes.
    const items = [];
    for (const r of rows) {
      try {
        items.push([
          col(r, "key"),
          core.storageValue(col(r, "value"), col(r, "compression_type", 0), col(r, "conversion_type", 1)),
        ]);
      } catch (_) {
        // An unreadable value is skipped, never logged.
      }
    }
    rows = null;
    for (const jar of jars) storeInto(store.origin, jar, items);
  }

  // [key, value] pairs into the local storage of an origin, in a cookie jar.
  // An origin Hune already holds data for keeps it: it is newer, and two
  // halves of a site's state do not mix. The storage service takes a value
  // only from a document of the origin: an empty one, in a windowless
  // browser, loads nothing from the site.
  function storeInto(origin, jar, items) {
    const principal = Services.scriptSecurityManager.createContentPrincipal(
      Services.io.newURI(origin),
      jar ? { userContextId: jar } : {},
    );
    const browser = Services.appShell.createWindowlessBrowser(false);
    try {
      browser.docShell.createAboutBlankDocumentViewer(principal, principal);
      const storage = browser.document.defaultView.localStorage;
      if (storage.length) return;
      for (const [key, value] of items) {
        try {
          storage.setItem(key, value);
        } catch (_) {
          // A value over the quota is skipped, never logged.
        }
      }
    } finally {
      browser.close();
    }
  }

  // When the user last clicked or typed on each site whose sign-in comes in,
  // as the profile's bounce tracking protection remembers it. Without it, a
  // sign-in provider crossed by a redirect before any click there in Hune
  // counts as a tracker, and its cookies are deleted about an hour later
  // (#174). The time stays the profile's, so it lapses when it would have
  // there (45 days); a site never clicked brings nothing and stays purged.
  // The service's one way in is a method named for tests.
  const BOUNCE_DB = "bounce-tracking-protection.sqlite";
  const USER_ACTIVATION = 1; // BounceTrackingProtectionStorage's EntryType
  async function activationsInto(copy, homes, sites, now) {
    if (!(await exists(copy))) return;
    let rows;
    const db = await openCopy(copy);
    try {
      rows = await db.execute("SELECT originAttributeSuffix, siteHost, timeStamp FROM sites WHERE entryType = :type", {
        type: USER_ACTIVATION,
      });
    } catch (_) {
      return;
    } finally {
      await db.close();
    }
    addActivations(
      rows.map((r) => {
        const site = col(r, "siteHost", "");
        const j = storedJarOf(col(r, "originAttributeSuffix", ""));
        return { site, time: col(r, "timeStamp", 0), jars: j && !j.partitionKey ? homes(site, j.jar) : [] };
      }),
      sites,
      now,
    );
  }

  // The same from a Chromium profile: its own bounce tracking protection
  // keeps in DIPS (btm_database.cc) the last click or key on each site, and
  // the last sign-in with a passkey, which counts as a click in Gecko too.
  // Before Chromium 134 (2025) the column had another name and its first dates
  // were made up from a score of the site: such a file brings nothing.
  async function chromiumActivationsInto(profileDir, sites, now) {
    await withCopies(profileDir, ["DIPS"], async (tmp) => {
      const copy = PathUtils.join(tmp, "DIPS");
      if (!(await exists(copy))) return;
      const db = await openCopy(copy);
      let rows;
      try {
        rows = await db.execute("SELECT site, last_user_activation_time, last_web_authn_assertion_time FROM bounces");
      } catch (_) {
        return;
      } finally {
        await db.close();
      }
      addActivations(
        rows.map((r) => ({
          site: col(r, "site", ""),
          time: 1000 * core.chromiumTimeMs(
            Math.max(col(r, "last_user_activation_time", 0), col(r, "last_web_authn_assertion_time", 0)),
          ),
          jars: [0],
        })),
        sites,
        now,
      );
    });
  }

  // Clicks ([{ site, time in microseconds, jars }]) on `sites` into Hune's
  // bounce tracking protection; a more recent one in Hune stays.
  function addActivations(clicks, sites, now) {
    const service = Cc["@mozilla.org/bounce-tracking-protection;1"].getService(Ci.nsIBounceTrackingProtection);
    const jarOf = (jar) => jar ? { userContextId: jar } : {};
    const known = new Map(); // jar -> site -> time
    for (const { site, time, jars } of clicks) {
      if (!sites.has(site) || !(time > 0 && time <= now * 1000)) continue;
      for (const jar of jars) {
        if (!known.has(jar)) {
          known.set(jar, new Map(service.testGetUserActivationHosts(jarOf(jar)).map((e) => [e.siteHost, e.timeStamp])));
        }
        if (!(known.get(jar).get(site) >= time)) service.testAddUserActivation(jarOf(jar), site, time);
      }
    }
  }

  // Cookie exceptions and storage access grants (core.isSigninPermission)
  // that have not expired, where `homes` says their site's container goes.
  // One the user already decided in Hune stays.
  async function permissionsInto(copy, homes, now) {
    if (!(await exists(copy))) return;
    let rows;
    const db = await openCopy(copy);
    try {
      rows = await db.execute("SELECT origin, type, permission, expireType, expireTime FROM moz_perms");
    } catch (_) {
      return;
    } finally {
      await db.close();
    }
    const P = Services.perms;
    for (const r of rows) {
      const type = col(r, "type", "");
      const expireType = col(r, "expireType", P.EXPIRE_NEVER);
      const expireTime = col(r, "expireTime", 0);
      if (!core.isSigninPermission(type)) continue;
      // Session ones are gone with the browser; policy ones belong to its policies.
      if (expireType !== P.EXPIRE_NEVER && !(expireType === P.EXPIRE_TIME && expireTime > now)) continue;
      try {
        const source = Services.scriptSecurityManager.createContentPrincipalFromOrigin(col(r, "origin", ""));
        const j = core.storedJar(source.originAttributes);
        if (!j || j.partitionKey) continue;
        for (const jar of homes(siteOf(source.host), j.jar)) {
          const principal = Services.scriptSecurityManager.createContentPrincipal(
            source.URI,
            jar ? { userContextId: jar } : {},
          );
          if (P.getPermissionObject(principal, type, true)) continue;
          P.addFromPrincipal(principal, type, col(r, "permission"), expireType, expireTime);
        }
      } catch (_) {
        // An origin Hune cannot hold is skipped.
      }
    }
  }

  // The tabs a profile's session files held (HuneFirstRun.tabsFromSessions);
  // a file that cannot be read is left out.
  async function sessionTabs(files) {
    if (!files) return [];
    const read = (p) => IOUtils.readJSON(p, { decompress: true }).catch(() => null);
    const firefox = (await Promise.all(files.firefox.map(read))).filter(Boolean);
    const zen = files.zen ? await read(files.zen) : null;
    return firstRun.tabsFromSessions({ firefox, zen }, MAX_TABS);
  }

  // The tabs that were open, as sleeping tabs (they load when selected),
  // pinned ones pinned, those of a tab group or a Zen folder in a collapsed
  // folder of that name: in this window, or, from the first launch window,
  // in the browser window once it has opened.
  async function geckoTabs(files, win) {
    const tabs = await sessionTabs(files);
    if (!tabs.length) return 0;
    return win?.gBrowser ? firstRun.openTabs(win, tabs) : firstRun.addTabs(tabs);
  }

  // Zen's spaces become Hune's (added to the ones Hune has, missing names
  // only), their tabs open in them: essentials and pinned tabs pinned,
  // folders as collapsed folders (top level only). A space of one of
  // `containers` (containersFor) gets its cookies, its tabs with it. A
  // session without spaces brings its tabs as the open tabs row does.
  async function zenSpaces(files, win, containers, places = []) {
    if (!files) return 0;
    const read = (p) => IOUtils.readJSON(p, { decompress: true }).catch(() => null);
    const firefox = (await Promise.all(files.firefox.map(read))).filter(Boolean);
    const zen = files.zen ? await read(files.zen) : null;
    const { spaces, tabs } = firstRun.spacesFromSessions({ firefox, zen, places }, MAX_TABS);
    if (!spaces.length) return geckoTabs(files, win);
    for (const space of spaces) {
      const own = containers.find((c) => c.from === space.container);
      if (!own) continue;
      own.placed = true;
      space.jar = own.jar;
      for (const tab of tabs) if (tab.space === space.name) tab.jar = own.jar;
    }
    firstRun.setupSpaces(spaces, tabs, { append: true });
    return tabs.length;
  }

  // Places ranks the address bar's suggestions and autofill by frecency,
  // which it recomputes in small chunks every few minutes: after an import
  // of thousands of pages, typing "m" would not offer the site the user
  // opens every day for a long while (#127). Recomputed at once here, for
  // the pages and the sites.
  // Run after the import is reported done, in the background: thousands of
  // pages take a while, and the window must not wait for it.
  let frecencyDue = false;
  function refreshFrecency() {
    frecencyDue = true;
  }
  function recalculateFrecencyInBackground() {
    if (!frecencyDue) return;
    frecencyDue = false;
    core.inBackground(async () => {
      const recalculator = Cc["@mozilla.org/places/frecency-recalculator;1"]
        .getService(Ci.nsIObserver).wrappedJSObject;
      await recalculator.recalculateAnyOutdatedFrecencies();
    }, (e) => console.error("[HuneImport] frecency", e?.name ?? "error"));
  }

  // The icons the source browser already holds, given to the bookmarks that
  // came in (HuneImportIcons.copyFromSource), from the copy of its icon
  // database; the network pass that follows asks only for the rest.
  let lastCopy = null;
  async function copySourceIcons(path, family) {
    lastCopy = null;
    if (!(await exists(path))) return;
    try {
      const { HuneImportIcons } = load("resource://hune-modules/HuneImportIcons.sys.mjs");
      lastCopy = await HuneImportIcons.copyFromSource(path, family);
      if (lastCopy.failed) {
        console.error("[HuneImport] source icons not kept", lastCopy.failed, lastCopy.errors.join(","));
      }
    } catch (e) {
      console.error("[HuneImport] source icons", e?.name ?? "error");
    }
  }

  async function runGecko(source, profile, kinds, win, report, options = {}) {
    lastCopy = null;
    let containers = [];
    const files = ["places.sqlite"];
    if (kinds.includes("bookmarks")) files.push("favicons.sqlite");
    if (kinds.includes("cookies")) files.push("cookies.sqlite", "permissions.sqlite", BOUNCE_DB);
    const zenSpacesRow = source.key === "zen" && kinds.includes("spaces");
    let placesSpaces = [];
    await withCopies(profile.dir, files, async (tmp) => {
      if (kinds.includes("bookmarks") || kinds.includes("history") || zenSpacesRow) {
        let db;
        try {
          db = await openCopy(PathUtils.join(tmp, "places.sqlite"));
        } catch (e) {
          for (const k of ["bookmarks", "history"]) {
            if (kinds.includes(k)) report(k, false, t("Could not be read. Close the browser and try again."));
          }
          db = null;
        }
        if (db) {
          try {
            if (zenSpacesRow) placesSpaces = await zenPlacesSpaces(db);
            if (kinds.includes("bookmarks")) {
              await step("bookmarks", report, () => geckoBookmarks(db, source.name));
              await copySourceIcons(PathUtils.join(tmp, "favicons.sqlite"), "gecko");
            }
            if (kinds.includes("history")) {
              await step("history", report, () =>
                geckoHistory(db, options.historyDays, (n) => report("history", null, n)));
            }
          } finally {
            await db.close();
          }
        }
      }
      if (kinds.includes("cookies")) {
        let db = null;
        try {
          db = await openCopy(PathUtils.join(tmp, "cookies.sqlite"));
        } catch (_) {
          report("cookies", false, t("Could not be read. Close the browser and try again."));
        }
        if (db) {
          await step("cookies", report, async () => {
            const got = await geckoSignins(db, tmp, source, profile);
            containers = got.containers;
            return got.count;
          });
        }
      }
    });
    if (kinds.includes("bookmarks") || kinds.includes("history")) refreshFrecency();
    const tabsSkipped = core.skippedForSpaces(source.key, kinds) === "tabs";
    if (kinds.includes("spaces")) {
      await step("spaces", report, async () =>
        zenSpaces(await sessionFiles(profile.dir) ?? profile.session, win, containers, placesSpaces));
    }
    // The containers no imported space has: a space each.
    const rest = containers.filter((c) => !c.placed);
    if (rest.length) {
      firstRun.setupSpaces(rest.map(({ name, jar }) => ({ name, jar })), [], { append: true });
    }
    if (tabsSkipped) report("tabs", "skipped", t("Skipped"));
    if (kinds.includes("tabs") && !tabsSkipped) {
      await step("tabs", report, async () =>
        geckoTabs(await sessionFiles(profile.dir) ?? profile.session, win));
    }
  }

  async function step(kind, report, fn) {
    report(kind, null);
    try {
      const n = await fn();
      report(kind, true, n);
    } catch (e) {
      console.error("[HuneImport]", kind, e?.name ?? "error");
      report(kind, false, t("Something went wrong."));
    }
  }

  // A Chromium profile's cookie database: Network/Cookies since Chrome 96,
  // Cookies before; null when there is none.
  async function chromiumCookieFile(dir) {
    for (const p of [PathUtils.join(dir, "Network", "Cookies"), PathUtils.join(dir, "Cookies")]) {
      if (await exists(p)) return p;
    }
    return null;
  }

  // The key a Chromium browser encrypts its "v10" cookies with: in Local
  // State, protected by Windows for this user (DPAPI), the key Firefox's
  // own migrator opens for Chromium passwords. Never logged; its bytes are
  // wiped once imported.
  async function chromiumKey(userDataDir) {
    const state = await IOUtils.readJSON(PathUtils.join(userDataDir, "Local State")).catch(() => null);
    const b64 = state?.os_crypt?.encrypted_key;
    if (typeof b64 !== "string") return null;
    const raw = atob(b64);
    if (!raw.startsWith("DPAPI")) return null;
    const { OSCrypto } = load("resource://gre/modules/OSCrypto_win.sys.mjs");
    const os = new OSCrypto();
    try {
      return await core.chromiumAesKey(os.decryptData(raw.slice(5), null, "bytes"));
    } catch (_) {
      return null;
    } finally {
      os.finalize();
    }
  }

  // Chromium sign-ins (#174), Windows only: cookies the browser encrypted
  // with the key above ("v10") or not at all come in, session ones as
  // session cookies. "v20" cookies are app-bound (Chrome 127 and later):
  // only the browser itself can open them, and Hune does not try; they are
  // counted, and the row says so. Partitioned cookies stay behind. Local
  // storage, which Chromium does not encrypt, comes too (chromiumStorage), and
  // when the user last used the sites that come in (chromiumActivationsInto).
  // Returns { count, left }.
  async function chromiumSignins(source, profile) {
    const dir = await chromiumProfileDir(source.key, profile.id);
    const file = dir && await chromiumCookieFile(dir);
    if (!file) return { count: 0, left: 0 };
    const stored = await chromiumStorage(dir);
    const userData = CHROMIUM_EXT_DATA[source.key]?.flat ? dir : PathUtils.parent(dir);
    const name = PathUtils.filename(file);
    return await withCopies(PathUtils.parent(file), [name], async (tmp) => {
      const db = await openCopy(PathUtils.join(tmp, name));
      let rows;
      let version = 0;
      try {
        rows = await db.execute("SELECT * FROM cookies");
        const meta = await db.execute("SELECT value FROM meta WHERE key = 'version'").catch(() => []);
        version = Number(meta[0] ? col(meta[0], "value", 0) : 0);
      } finally {
        await db.close();
      }
      const key = await chromiumKey(userData);
      const now = Date.now();
      const msService = Services.vc.compare(Services.appinfo.platformVersion, "141") >= 0;
      const cookies = [];
      let left = 0;
      for (const r of rows) {
        if (col(r, "top_frame_site_key", "")) continue;
        const session = !col(r, "is_persistent", 1);
        const ms = core.chromiumTimeMs(col(r, "expires_utc", 0));
        if (!session && ms <= now) continue;
        let value = col(r, "value", "") ?? "";
        const enc = col(r, "encrypted_value", null);
        const bytes = enc?.length ? (enc instanceof Uint8Array ? enc : Uint8Array.from(enc)) : null;
        if (bytes) {
          if (core.chromiumCipher(bytes) !== "v10" || !key) {
            left++;
            continue;
          }
          try {
            value = await core.chromiumCookieValue(bytes, key, version);
          } catch (_) {
            left++;
            continue;
          }
        }
        cookies.push({
          host: col(r, "host_key"),
          path: col(r, "path", "/"),
          name: col(r, "name", ""),
          value,
          secure: !!col(r, "is_secure"),
          httpOnly: !!col(r, "is_httponly"),
          session,
          expiry: session ? Number.MAX_SAFE_INTEGER : msService ? ms : Math.floor(ms / 1000),
          sameSite: core.chromiumSameSite(col(r, "samesite", -1)),
          schemeMap: core.chromiumSchemeMap(col(r, "source_scheme", 0)),
        });
      }
      rows = null;
      const count = addCookies(cookies);
      const sites = new Set([...cookies.map((c) => c.host), ...stored].map(siteOf));
      cookies.length = 0;
      try {
        await chromiumActivationsInto(dir, sites, now);
      } catch (e) {
        console.error("[HuneImport] sites in use", e?.name ?? "error");
      }
      return { count, left };
    });
  }

  // A Chromium profile's local storage (#333), read in memory from its LevelDB
  // folder; a store that cannot be read is left out. Never logged; the bytes
  // are wiped. Returns the hosts it brought.
  async function chromiumStorage(profileDir) {
    const dir = PathUtils.join(profileDir, "Local Storage", "leveldb");
    const files = [];
    const hosts = [];
    let store = new Map();
    try {
      const { chromiumLocalStorage, readLevelDB } = load("resource://hune-modules/HuneLevelDB.mjs");
      const names = (await IOUtils.getChildren(dir).catch(() => [])).map((p) => PathUtils.filename(p));
      store = await readLevelDB(names, async (n) => {
        const bytes = await IOUtils.read(PathUtils.join(dir, n)).catch(() => null);
        if (bytes) files.push(bytes);
        return bytes;
      });
      for (const [origin, items] of chromiumLocalStorage(store)) {
        storeInto(origin, 0, items);
        hosts.push(new URL(origin).hostname);
        // One site at a time: the import page keeps moving.
        await new Promise((ok) => setTimeout(ok));
      }
    } catch (e) {
      console.error("[HuneImport] local storage", e?.name ?? "error");
    } finally {
      // A value from a compressed block is a copy of its own.
      for (const bytes of [...files, ...store.values()]) bytes.fill(0);
    }
    return hosts;
  }

  // The tabs that were open in a Chromium browser, as sleeping tabs: pinned
  // ones pinned, those of a named tab group in a collapsed folder of that
  // name. An encrypted or unreadable session says so on its row, and a
  // session with no web page open says there was nothing to import. On
  // Vivaldi's "Spaces and pinned tabs" row (`row`), its workspaces come in as
  // spaces, their tabs in them.
  async function chromiumTabs(source, profile, win, report, row = "tabs") {
    report(row, null);
    let outcome;
    try {
      const { status, tabs } = await chromiumSessionRead(source.key, profile.id);
      const found = row === "spaces" && status === "ok"
        ? core.vivaldiSpaces(await vivaldiWorkspacesOf(source.key, profile.id), tabs)
        : null;
      let opened = 0;
      if (found?.spaces.length) {
        firstRun.setupSpaces(found.spaces, found.tabs, { append: true });
        opened = firstRun.waitingSpaceTabs([], found.tabs).length;
      } else if (tabs.length) {
        // Also when Vivaldi's list of workspaces is gone since it was offered.
        opened = win?.gBrowser ? firstRun.openTabs(win, tabs) : firstRun.addTabs(tabs);
      }
      outcome = core.chromiumTabsOutcome(status, tabs.length, opened);
    } catch (e) {
      console.error("[HuneImport] tabs", e?.name ?? "error");
      outcome = { row: "failed" };
    }
    if (outcome.row === "done") report(row, true, outcome.count);
    else if (outcome.row === "nothing") report(row, "skipped", t("Nothing to import: no web page was open."));
    else if (outcome.row === "encrypted") report(row, false, t("The browser encrypts its open tabs: they cannot be read."));
    else if (outcome.row === "unreadable") report(row, false, t("Could not be read. Close the browser and try again."));
    else report(row, false, t("Something went wrong."));
  }

  async function runChromium(source, profile, kinds, win, report, options = {}) {
    // Arc's spaces are its sidebar (chromiumMigrate); Vivaldi's, its session.
    const spaces = source.key === "vivaldi" && kinds.includes("spaces");
    await chromiumMigrate(source, profile, spaces ? kinds.filter((k) => k !== "spaces") : kinds, report, options);
    if (spaces) await chromiumTabs(source, profile, win, report, "spaces");
    else if (kinds.includes("tabs")) await chromiumTabs(source, profile, win, report);
  }

  async function chromiumMigrate(source, profile, kinds, report, options = {}) {
    lastCopy = null;
    const { MigrationUtils } = load(MIGRATION);
    const R = MigrationUtils.resourceTypes;
    const map = {
      bookmarks: R.BOOKMARKS,
      history: R.HISTORY,
      passwords: R.PASSWORDS,
      formdata: R.FORMDATA,
    };
    if (kinds.includes("spaces")) {
      report("spaces", null);
      let brought;
      try {
        brought = await importArcSpaces(profile.id);
      } catch (e) {
        console.error("[HuneImport] spaces", e?.name ?? "error");
        report("spaces", false, t("Something went wrong."));
      }
      // No space in the sidebar for this profile: the bookmarks the migrator
      // finds come in instead, and if there are none the row says so rather
      // than reporting an import of nothing.
      const outcome = core.arcSpacesOutcome(brought, profile.kinds, kinds);
      kinds = outcome.kinds;
      if (outcome.row === "done") report("spaces", true, brought);
      else if (outcome.row === "skipped") report("spaces", "skipped", t("Skipped"));
      else if (outcome.row === "nothing") {
        report("spaces", "skipped", t("Nothing to import: Arc has no spaces for this profile."));
      }
    }
    if (kinds.includes("cookies")) {
      report("cookies", null);
      try {
        const { count, left } = await chromiumSignins(source, profile);
        if (left && !count) report("cookies", false, t("Locked by the browser: sign in again on those sites."));
        else {
          report("cookies", true, left
            ? fmt("{count}, {left} locked by the browser", { count: count.toLocaleString(), left: left.toLocaleString() })
            : count);
        }
      } catch (_) {
        report("cookies", false, t("Could not be read. Close the browser and try again."));
      }
      kinds = kinds.filter((k) => k !== "cookies");
    }
    // Arc's bookmarks are its sidebar (Firefox's Arc migrator turns the
    // spaces and Favorites into bookmark folders): with the spaces brought
    // in as spaces, the same tabs would come in twice.
    const arcSpaces = core.arcBookmarksSkipped(source.key, kinds);
    if (arcSpaces) report("bookmarks", "skipped", t("Skipped"));
    let bits = 0;
    const direct = kinds.filter((k) =>
      k !== "spaces" && k !== "tabs" &&
      !(k === "passwords" && profile.csvPasswords) &&
      !(k === "bookmarks" && arcSpaces)
    );
    const ownHistory = direct.includes("history") &&
      await chromiumWalHistory(source.key, profile.id);
    // Opera: the migrator reads only part of the bookmarks, sometimes none.
    const opera = direct.includes("bookmarks")
      ? await chromiumOperaBookmarks(source.key, profile.id)
      : [];
    const ownBookmarks = opera.length > 0 &&
      !(await source.migrator.getMigrateData(profile.raw) & R.BOOKMARKS);
    const migrated = direct.filter((k) =>
      !(k === "history" && ownHistory) && !(k === "bookmarks" && ownBookmarks)
    );
    if (ownHistory) {
      await step("history", report, () =>
        chromiumHistory(source.key, profile.id, options.historyDays, (n) => report("history", null, n)));
      refreshFrecency();
    }
    let operaFailed = false;
    if (opera.length) {
      if (ownBookmarks) report("bookmarks", null);
      try {
        const { PlacesUtils } = load("resource://gre/modules/PlacesUtils.sys.mjs");
        await MigrationUtils.insertManyBookmarksWrapper(opera, PlacesUtils.bookmarks.unfiledGuid);
      } catch (e) {
        console.error("[HuneImport] bookmarks", e?.name ?? "error");
        operaFailed = true;
      }
      if (ownBookmarks) report("bookmarks", !operaFailed, operaFailed ? t("Something went wrong.") : "");
    }
    for (const k of migrated) bits |= map[k] ?? 0;
    // Never migrate(0): 0 is every resource type.
    if (!bits && !ownBookmarks) return;
    if (bits) {
      const byBit = new Map(migrated.map((k) => [map[k], k]));
      for (const k of migrated) report(k, null);
      const done = new Set();
      try {
        await source.migrator.migrate(bits, false, profile.raw, (type, success, _details, count) => {
        const kind = byBit.get(type);
        if (!kind) return;
        done.add(kind);
        // The count is what the source held, not what came in: not shown.
        const ok = !!success && !(kind === "bookmarks" && operaFailed);
        report(kind, ok, ok ? "" : t("Something went wrong."));
      });
      } catch (e) {
        console.error("[HuneImport] migrate", e?.name ?? "error");
        for (const k of migrated) {
          if (!done.has(k)) report(k, false, t("Something went wrong."));
        }
        done.clear();
        for (const k of migrated) done.add(k);
      }
      for (const k of migrated) if (!done.has(k)) report(k, true, "");
    }
    if (direct.includes("bookmarks") || direct.includes("history")) refreshFrecency();
    // The migrator may bring some icons; the rest come from a copy of the
    // profile's own icon database.
    if (!direct.includes("bookmarks")) return;
    try {
      const dir = await chromiumProfileDir(source.key, profile.id);
      if (dir) {
        await withCopies(dir, ["Favicons"], (tmp) =>
          copySourceIcons(PathUtils.join(tmp, "Favicons"), "chromium"));
      }
    } catch (e) {
      console.error("[HuneImport] source icons", e?.name ?? "error");
    }
  }

  // ---------------------------------------------------------- files

  function pickFile(win, title, filters) {
    return new Promise((resolve) => {
      const fp = Cc["@mozilla.org/filepicker;1"].createInstance(Ci.nsIFilePicker);
      fp.init(win.browsingContext, title, Ci.nsIFilePicker.modeOpen);
      for (const [name, pattern] of filters) fp.appendFilter(name, pattern);
      fp.open((result) => {
        resolve(result === Ci.nsIFilePicker.returnOK ? fp.file.path : null);
      });
    });
  }

  const pickPasswordFile = (win) =>
    pickFile(win, t("Choose the exported passwords"), [
      ["CSV", "*.csv"],
      ["TSV", "*.tsv"],
    ]);

  async function importPasswordFile(win) {
    const path = await pickPasswordFile(win);
    if (!path) return null;
    return importPasswordPath(path);
  }

  async function importPasswordPath(path) {
    const { LoginCSVImport } = load("resource://gre/modules/LoginCSVImport.sys.mjs");
    // The file is read here: a byte-order mark or semicolons (French-locale
    // exports) and rows without a password are put right in a temporary copy,
    // deleted at once. Nothing of its content is logged.
    let file = path;
    let tmp = null;
    const fixed = core.normalizePasswordCsv(await IOUtils.readUTF8(path));
    if (fixed.changed) {
      // In a folder of its own, private to the user, removed at once.
      tmp = PathUtils.join(
        PathUtils.tempDir,
        `${TMP_PREFIX}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
      );
      file = PathUtils.join(tmp, "passwords.csv");
    }
    let summary;
    try {
      if (tmp) {
        await IOUtils.makeDirectory(tmp, { permissions: 0o700 });
        await IOUtils.writeUTF8(file, fixed.text, { mode: "create" });
      }
      summary = await LoginCSVImport.importFromCSV(file);
    } finally {
      if (tmp) await IOUtils.remove(tmp, { recursive: true, ignoreAbsent: true }).catch(() => {});
    }
    let added = 0;
    let updated = 0;
    for (const entry of summary) {
      if (entry.result === "added") added++;
      else if (entry.result === "modified") updated++;
    }
    return { path, added, updated };
  }

  async function importBookmarksFile(win) {
    const path = await pickFile(win, t("Choose a bookmarks file"), [
      ["HTML", "*.html;*.htm"],
      ["JSON", "*.json"],
    ]);
    if (!path) return null;
    const before = (await bookmarkedUrls()).size;
    if (/\.json$/i.test(path)) {
      const { BookmarkJSONUtils } = load("resource://gre/modules/BookmarkJSONUtils.sys.mjs");
      await BookmarkJSONUtils.importFromFile(path, { replace: false });
    } else {
      const { BookmarkHTMLUtils } = load("resource://gre/modules/BookmarkHTMLUtils.sys.mjs");
      await BookmarkHTMLUtils.importFromURL(PathUtils.toFileURI(path), { replace: false });
    }
    return { path, added: (await bookmarkedUrls()).size - before };
  }

  // ---------------------------------------------------------- interface

  // The browser's own icon, read from its installed program at run time
  // (moz-icon:// asks Windows for the .exe's icon: nothing is copied into
  // Hune). Windows only; elsewhere, or when the program is not where the
  // browser installs by default, a neutral mark (below) stands in.
  const EXE = {
    firefox: ["%PF%\\Mozilla Firefox\\firefox.exe"],
    librewolf: ["%PF%\\LibreWolf\\librewolf.exe"],
    zen: ["%PF%\\Zen Browser\\zen.exe", "%LAD%\\Programs\\Zen Browser\\zen.exe"],
    waterfox: ["%PF%\\Waterfox\\waterfox.exe"],
    chrome: ["%PF%\\Google\\Chrome\\Application\\chrome.exe", "%PF86%\\Google\\Chrome\\Application\\chrome.exe", "%LAD%\\Google\\Chrome\\Application\\chrome.exe"],
    chromium: ["%LAD%\\Chromium\\Application\\chrome.exe"],
    "chromium-edge": ["%PF86%\\Microsoft\\Edge\\Application\\msedge.exe", "%PF%\\Microsoft\\Edge\\Application\\msedge.exe"],
    brave: ["%PF%\\BraveSoftware\\Brave-Browser\\Application\\brave.exe", "%LAD%\\BraveSoftware\\Brave-Browser\\Application\\brave.exe"],
    vivaldi: ["%LAD%\\Vivaldi\\Application\\vivaldi.exe", "%PF%\\Vivaldi\\Application\\vivaldi.exe"],
    opera: ["%LAD%\\Programs\\Opera\\opera.exe"],
    "opera-gx": ["%LAD%\\Programs\\Opera GX\\opera.exe"],
    "chromium-360se": ["%AD%\\360se6\\Application\\360se.exe", "%PF86%\\360se6\\Application\\360se.exe", "%LAD%\\360se6\\Application\\360se.exe"],
  };
  // The browser's own program icon comes first: the real logo, read from
  // the program installed on this computer (it was found there). Then the
  // marks packaged in pages/browsers/, then its first letter. All of them
  // sit on the same plate (tokens.css, "agent P").
  const LOGO = {
    chrome: "chrome",
    "chrome-beta": "chrome",
    "chrome-dev": "chrome",
    canary: "chrome",
    "chromium-edge": "edge",
    "chromium-edge-beta": "edge",
    firefox: "fox",
    librewolf: "librewolf",
    zen: "zen",
    brave: "brave",
    vivaldi: "vivaldi",
    opera: "opera",
    "opera-gx": "opera",
    safari: "safari",
    arc: "arc",
    chromium: "chromium",
    waterfox: "waterfox",
    "chromium-360se": "360",
  };
  const packagedLogo = (key) =>
    LOGO[key] ? `chrome://hune-pages/content/browsers/${LOGO[key]}.svg` : null;
  async function browserIcon(key) {
    return (await programIcon(key)) ?? packagedLogo(key);
  }
  async function programIcon(key) {
    if (OS !== "WINNT") return null;
    const vars = {
      "%PF%": Services.env.get("ProgramFiles"),
      "%PF86%": Services.env.get("ProgramFiles(x86)"),
      "%LAD%": Services.env.get("LOCALAPPDATA"),
      "%AD%": Services.env.get("APPDATA"),
    };
    for (const template of EXE[key] ?? []) {
      const base = vars[template.match(/^%\w+%/)[0]];
      if (!base) continue;
      const path = base + template.replace(/^%\w+%/, "");
      try {
        if (!(await IOUtils.exists(path))) continue;
        const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
        file.initWithPath(path);
        return `moz-icon://${Services.io.newFileURI(file).spec}?size=32`;
      } catch (_) { /* try the next place */ }
    }
    return null;
  }
  /**
   * Puts the browser's icon on its plate. A program icon that does not
   * load, or that Windows answers with its generic program icon (the .exe
   * found but its icon not readable), gives way to the packaged mark, so a
   * browser Hune knows never shows a globe; the letter stays for a browser
   * with neither.
   */
  function showLogo(logo, url, key, name) {
    if (!url) return;
    const packaged = packagedLogo(key);
    const img = document.createElement("img");
    img.alt = "";
    const set = (src) => {
      img.classList.toggle("packaged", src.startsWith("chrome://hune-pages/"));
      img.src = src;
    };
    img.addEventListener("error", () => {
      if (packaged && img.getAttribute("src") !== packaged) set(packaged);
      else img.replaceWith(neutralMark(name));
    });
    if (url.startsWith("moz-icon:") && packaged) {
      img.addEventListener("load", async () => {
        if (img.getAttribute("src") === url && await isGenericIcon(img)) set(packaged);
      }, { once: true });
    }
    set(url);
    logo.replaceChildren(img);
  }
  let genericIcon = null;
  /** True when a loaded moz-icon is Windows' icon for any program. */
  async function isGenericIcon(img) {
    try {
      genericIcon ??= new Promise((ok, no) => {
        const g = new Image();
        g.onload = () => ok(g);
        g.onerror = no;
        g.src = "moz-icon://.exe?size=32";
      });
      const g = await genericIcon;
      const pixels = (image) => {
        const c = document.createElement("canvas");
        c.width = c.height = 32;
        const x = c.getContext("2d");
        x.drawImage(image, 0, 0, 32, 32);
        return x.getImageData(0, 0, 32, 32).data;
      };
      const a = pixels(img);
      const b = pixels(g);
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
      return true;
    } catch (_) {
      return false;
    }
  }
  /** The browser's first letter, for a browser with no mark and no program icon. */
  function neutralMark(name) {
    const s = el("span", "letter", String(name ?? "?").slice(0, 1).toUpperCase());
    s.setAttribute("aria-hidden", "true");
    return s;
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  const iconRows = new WeakMap();

  /** The icon pass's status line, Cancel and "Try the others again". */
  function iconControls() {
    const stop = el("button", "btn sm ghost imp-icons-stop", t("Cancel"));
    stop.type = "button";
    stop.hidden = true;
    const again = el("button", "btn sm ghost imp-icons-again", t("Try the others again"));
    again.type = "button";
    again.hidden = true;
    const status = el("span", "imp-icons-status");
    status.setAttribute("role", "status");
    return { stop, again, status };
  }

  /**
   * The Icons row of the welcome tour's list (RC14, Thomas's last test): a
   * row like the others from the start, its box ticked by default, its
   * label and promise, its count, Cancel while the pass runs and the same
   * round mark in the box's place (offerIcons draws into it).
   */
  function iconRow() {
    const row = el("label", "imp-icons imp-icons-row");
    const input = el("input", "check");
    input.type = "checkbox";
    input.value = "icons";
    input.checked = true;
    const main = el("span", "main");
    main.append(
      el("span", "t", t("Icons")),
      el("span", "d", t("Hune asks each site once for its icon, without cookies.")),
    );
    const { stop, again, status } = iconControls();
    const mark = el("span", "imp-bar");
    mark.append(el("i"));
    row.append(input, main, status, el("span", "meta imp-count"), stop, again, mark);
    return row;
  }

  // After an import: imported bookmarks have no icon yet. The import's
  // click starts the icon pass at once (HuneImportIcons.sys.mjs, which keeps
  // it going if this page closes). One count per site, one total; "Try the
  // others again" shows only once a pass has ended with sites left, and
  // asks every one of them again (RC6, A1 to A3). With `row` (the welcome
  // tour's list) `box` is the Icons row iconRow() drew with the list; with
  // `after` it waits with the other rows and the pass starts when `after`
  // resolves true (the bookmarks are in).
  async function offerIcons(box, { start = true, row = false, after = null } = {}) {
    const { HuneImportIcons } = load("resource://hune-modules/HuneImportIcons.sys.mjs");
    // A new import in the same box: the last row stops drawing into it.
    iconRows.get(box)?.();
    // Counts only, for the checks: what the source's own icons gave.
    box.dataset.copied = String(lastCopy?.stored ?? 0);
    box.dataset.copyFailed = String(lastCopy?.failed ?? 0);
    let fill, stop, again, status, count = null;
    if (row) {
      fill = box.querySelector(".imp-bar > i");
      stop = box.querySelector(".imp-icons-stop");
      again = box.querySelector(".imp-icons-again");
      status = box.querySelector(".imp-icons-status");
      count = box.querySelector(".imp-count");
    } else {
      box.replaceChildren();
      const note = el("p", "imp-note", t("Hune asks each site once for its icon, without cookies."));
      const bar = el("span", "imp-icons-bar");
      fill = el("i");
      bar.append(fill);
      ({ stop, again, status } = iconControls());
      const actions = el("div", "imp-icons-actions");
      actions.append(status, stop, again);
      box.append(note, bar, actions);
    }
    let waiting = Boolean(after);
    const draw = (st) => {
      const phase = core.iconRowPhase(st, waiting);
      if (row) box.dataset.state = core.iconRowState(phase, st.running);
      box.dataset.running = String(phase !== "waiting" && st.running);
      box.dataset.total = String(st.total);
      box.dataset.found = String(st.found);
      box.dataset.done = String(st.done);
      box.dataset.cancelled = String(st.cancelled);
      box.dataset.runs = String(st.runs);
      box.dataset.asked = String(st.lastAsked);
      fill.style.width = st.total ? `${Math.round((st.done / st.total) * 100)}%` : "0";
      // The bar and the status line keep their place from the first draw to
      // the end, so the box never changes height (RC10, A3).
      box.dataset.phase = phase;
      stop.hidden = phase === "waiting" || !st.running;
      again.hidden = phase === "waiting" || !st.canRetry;
      if (count) {
        const c = core.iconRowCount(st, phase);
        count.textContent = phase === "waiting"
          ? t("Waiting")
          : c
          ? `${c.n.toLocaleString()} / ${c.total.toLocaleString()}`
          : "";
      }
      if (phase === "waiting") {
        status.textContent = "";
      } else if (phase === "finishing") {
        status.textContent = fmt("Finishing, {done} of {total} sites. You can continue.", { done: st.done, total: st.total });
      } else if (st.running) {
        status.textContent = fmt("{done} of {total} sites", { done: st.done, total: st.total });
      } else if (st.runs) {
        status.textContent = fmt(
          st.cancelled
            ? "Stopped. {found} of {total} sites now have an icon."
            : "{found} of {total} sites now have an icon.",
          { found: st.found, total: st.total },
        );
      }
    };
    const off = HuneImportIcons.subscribe(draw);
    // The row's buttons outlive a pass: the next one drops this one's.
    const buttons = new AbortController();
    iconRows.set(box, () => {
      off();
      buttons.abort();
    });
    addEventListener("unload", off, { once: true });
    stop.addEventListener("click", () => HuneImportIcons.cancel(), { signal: buttons.signal });
    again.addEventListener("click", () => {
      again.hidden = true;
      HuneImportIcons.retry().catch((e) => console.error("[HuneImport] icons", e?.name ?? "error"));
    }, { signal: buttons.signal });
    draw(HuneImportIcons.state());
    if (!start) return;
    // The row stays where it is to the end: skipped when the bookmarks did
    // not come in, checked when every site already has its icon.
    const settle = (phase, text) => {
      off();
      box.dataset.running = "false";
      box.dataset.phase = phase;
      box.dataset.state = core.iconRowState(phase, false);
      stop.hidden = true;
      again.hidden = true;
      count.textContent = text;
    };
    if (after && !(await after)) {
      if (row) settle("skipped", t("Skipped"));
      else box.replaceChildren();
      return;
    }
    let urls = [];
    try {
      urls = await HuneImportIcons.missing();
    } catch (e) {
      console.error("[HuneImport] icons", e?.name ?? "error");
    }
    if (!urls.length) {
      if (row) settle("done", "0");
      else {
        off();
        box.replaceChildren();
      }
      return;
    }
    waiting = false;
    draw(HuneImportIcons.state());
    HuneImportIcons.start(urls).catch((e) => console.error("[HuneImport] icons", e?.name ?? "error"));
  }

  // ---------------------------------------------------------- extensions

  // The extension list of the welcome tour's Extensions step and of
  // Settings, Import (RC6, A10): every extension found, Firefox-family ones
  // to bring as they are, Chromium ones through their addons.mozilla.org
  // version when one is known (core.extensionOffer), the rest greyed with
  // the reason. A box per extension, all or none, a search, a scrolling
  // list. Icons are read from the other browser's own files.
  const EXT_ICON_MAX = 256 * 1024;

  function readZipEntry(jarRoot, entry) {
    const inner = jarRoot.slice(4, jarRoot.indexOf("!/"));
    const file = Services.io.newURI(inner).QueryInterface(Ci.nsIFileURL).file;
    const zip = Cc["@mozilla.org/libjar/zip-reader;1"].createInstance(Ci.nsIZipReader);
    zip.open(file);
    try {
      if (!zip.hasEntry(entry)) return null;
      const stream = zip.getInputStream(entry);
      const bin = Cc["@mozilla.org/binaryinputstream;1"].createInstance(Ci.nsIBinaryInputStream);
      bin.setInputStream(stream);
      const n = stream.available();
      if (!n || n > EXT_ICON_MAX) return null;
      return new Uint8Array(bin.readByteArray(n));
    } finally {
      zip.close();
    }
  }

  async function extensionIcon(row) {
    if (!row.icon) return null;
    try {
      let bytes = null;
      if (row.dir) {
        bytes = await IOUtils.read(PathUtils.join(row.dir, ...row.icon.split("/")), { maxBytes: EXT_ICON_MAX });
      } else if (row.root.startsWith("jar:file:")) {
        bytes = readZipEntry(row.root, row.icon);
      } else if (row.root.startsWith("file:")) {
        const dir = Services.io.newURI(row.root).QueryInterface(Ci.nsIFileURL).file.path;
        bytes = await IOUtils.read(PathUtils.join(dir, ...row.icon.split("/")), { maxBytes: EXT_ICON_MAX });
      }
      const type = bytes && core.sniffImage(bytes);
      return type ? core.dataUrlOf(bytes, type) : null;
    } catch (_) {
      return null;
    }
  }

  /** The rows of the Extensions step for a source's profile. */
  async function extensionRows(source, profile) {
    const gecko = source.family === "gecko" ? profile.extensions ?? [] : [];
    const chromium = source.family === "chromium" ? profile.chromiumExtensions ?? [] : [];
    const ids = [
      ...gecko.map((e) => e.id),
      ...chromium.map((e) => core.amoEquivalent(e)?.amoId).filter(Boolean),
    ];
    let installed = [];
    try {
      installed = await load("resource://hune-modules/HuneImportExtensions.sys.mjs")
        .HuneImportExtensions.installedIds(ids);
    } catch (e) {
      console.error("[HuneImport] extensions", e?.name ?? "error");
    }
    return core.extensionOffer({ gecko, chromium }, installed);
  }

  const EXT_TAGS = {
    direct: "Same extension",
    equivalent: "Equivalent",
    installed: "Already in Hune",
    none: "Not available",
  };

  /**
   * The list, drawn: { el, ticked(): keys, toInstall(): AMO ids }.
   * `onChange` runs when a box, the search or all / none changes.
   */
  function extensionList(rows, source, { onChange } = {}) {
    const box = el("div", "imp-ext ext-pick");
    const tools = el("div", "ext-tools");
    const search = el("input", "field ext-search");
    search.type = "search";
    search.placeholder = t("Search extensions");
    search.setAttribute("aria-label", t("Search extensions"));
    const count = el("span", "ext-count");
    count.setAttribute("role", "status");
    const all = el("button", "btn sm ghost ext-all", t("Select all"));
    all.type = "button";
    const none = el("button", "btn sm ghost ext-none", t("Select none"));
    none.type = "button";
    tools.append(search, count, all, none);
    const ul = el("ul", "imp-ext-list");
    ul.setAttribute("aria-label", t("Extensions"));
    const empty = el("p", "imp-note ext-empty", t("No extension matches."));
    empty.hidden = true;
    const inputs = new Map();
    for (const row of rows) {
      const li = el("li", "imp-ext-item");
      li.dataset.kind = row.kind;
      li.dataset.key = row.key;
      const label = el("label", "ext-row");
      const input = el("input", "check");
      input.type = "checkbox";
      input.value = row.key;
      const can = row.kind === "direct" || row.kind === "equivalent";
      input.disabled = !can;
      input.checked = can && row.checked;
      const icon = el("span", "ext-icon");
      icon.append(neutralMark(row.name));
      extensionIcon(row).then((url) => {
        if (!url) return;
        const img = document.createElement("img");
        img.alt = "";
        img.src = url;
        icon.replaceChildren(img);
      });
      const main = el("span", "ext-main");
      main.append(el("span", "imp-ext-name", row.name));
      const sub = row.kind === "direct"
        ? fmt("From {browser}", { browser: source.name }) +
          (row.checked ? "" : ` · ${t("Turned off there")}`)
        : row.kind === "equivalent"
        ? fmt("Equivalent on addons.mozilla.org: {name}", { name: row.equivalent })
        : row.kind === "installed"
        ? t("Already in Hune")
        : t("Made for Chrome only: no version for Hune is known");
      main.append(el("span", "ext-sub", sub));
      label.append(input, icon, main, el("span", `tag ext-tag ${row.kind}`, t(EXT_TAGS[row.kind])));
      li.append(label);
      ul.append(li);
      inputs.set(row.key, input);
    }
    const tickable = [...inputs.values()].filter((i) => !i.disabled);
    function update() {
      const n = tickable.filter((i) => i.checked).length;
      count.textContent = fmt("{n} of {total} selected", { n, total: tickable.length });
      all.disabled = tickable.every((i) => i.checked);
      none.disabled = n === 0;
      onChange?.();
    }
    ul.addEventListener("change", update);
    const setAll = (on) => {
      // All or none acts on what the search shows.
      for (const i of tickable) if (!i.closest("li").hidden) i.checked = on;
      update();
    };
    all.addEventListener("click", () => setAll(true));
    none.addEventListener("click", () => setAll(false));
    search.addEventListener("input", () => {
      const shown = new Set(core.filterExtensions(rows, search.value).map((r) => r.key));
      for (const li of ul.children) li.hidden = !shown.has(li.dataset.key);
      empty.hidden = shown.size > 0;
    });
    box.append(tools, ul, empty);
    update();
    const ticked = () => [...inputs].filter(([, i]) => i.checked && !i.disabled).map(([k]) => k);
    return {
      el: box,
      ticked,
      toInstall: () => core.extensionsToInstall(rows, ticked()),
      inputs,
    };
  }

  // The themed select of Hune's pages (ui-select.js); nothing native.
  function choice(options, value, label, className) {
    return globalThis.HuneSelect.create({
      options: options.map(([v, text]) => ({ value: v, label: text })),
      value,
      label,
      className,
    });
  }

  function profileChoice(source, onPick) {
    const select = choice(
      source.profiles.map((p, i) => [String(i), [p.name, ago(p.used)].filter(Boolean).join(" · ")]),
      "0",
      t("Profile"),
      "profile-choice",
    );
    select.addEventListener("change", () => onPick(source.profiles[Number(select.value)]));
    return select;
  }

  const HISTORY_RANGES = [["90", "Last 90 days"], ["all", "Everything"]];

  function chromeWindow() {
    try {
      return window.browsingContext?.topChromeWindow ??
        Services.wm.getMostRecentWindow("navigator:browser");
    } catch (_) {
      return Services.wm.getMostRecentWindow("navigator:browser");
    }
  }

  function ago(ms) {
    if (!ms) return "";
    const days = Math.floor((Date.now() - ms) / 864e5);
    if (days < 1) return t("used today");
    if (days < 2) return t("used yesterday");
    return fmt("used {n} days ago", { n: days });
  }

  // Draws the importer in `box`: the browsers found, a profile, what to
  // bring, then progress and what came in.
  async function mount(box) {
    sweepCopies();
    box.classList.add("hune-import");
    box.replaceChildren(el("p", "imp-wait", t("Looking for browsers…")));
    let sources = [];
    let older = [];
    try {
      ({ shown: sources, hidden: older } = await rankedSources());
    } catch (e) {
      console.error("[HuneImport] list", e);
    }
    box.replaceChildren();

    const list = el("div", "imp-sources");
    list.setAttribute("role", "radiogroup");
    list.setAttribute("aria-label", t("Import from"));
    const detail = el("div", "imp-detail");
    box.append(list, detail);

    if (!sources.length) {
      list.append(el("p", "imp-none", t("No other browser found on this computer.")));
      if (OS === "WINNT") list.append(el("p", "imp-none", t("Arc is looked for in the Packages folder of your local app data.")));
    }

    let chosen = null;
    const pick = (source, button) => {
      chosen = source;
      for (const b of list.querySelectorAll(".imp-source")) {
        b.setAttribute("aria-checked", String(b === button));
      }
      drawDetail(source);
    };
    const addSource = (source, i, before = null) => {
      const b = el("button", "imp-source");
      b.type = "button";
      b.setAttribute("role", "radio");
      b.dataset.family = source.family;
      b.dataset.key = source.key;
      const avatar = el("span", "imp-avatar");
      avatar.dataset.tone = String(i % 3);
      avatar.append(neutralMark(source.name));
      browserIcon(source.key).then((url) => showLogo(avatar, url, source.key, source.name));
      const text = el("span", "imp-text");
      text.append(el("span", "imp-name", source.name));
      const p = source.profiles[0];
      text.append(el(
        "span",
        "imp-sub",
        source.profiles.length > 1
          ? fmt("{n} profiles", { n: source.profiles.length })
          : ago(p.used) || t("Found on this computer"),
      ));
      b.append(avatar, text);
      if (source.isDefault) {
        b.dataset.default = "true";
        b.append(el("span", "imp-tag", t("Default")));
      }
      b.addEventListener("click", () => pick(source, b));
      list.insertBefore(b, before);
    };
    sources.forEach((source, i) => addSource(source, i));
    // Browsers not used for a while (core.RECENT_USE_DAYS) wait behind a
    // button: nothing is out of reach.
    if (older.length) {
      const more = el("button", "imp-link imp-more", t("Show all browsers"));
      more.type = "button";
      more.addEventListener("click", () => {
        older.forEach((source, i) => addSource(source, sources.length + i, more));
        sources = [...sources, ...older];
        older = [];
        more.remove();
      });
      list.append(more);
    }

    // From files, for browsers elsewhere or exports.
    const files = el("div", "imp-files");
    files.append(el("span", "imp-files-label", t("Or from a file:")));
    const pw = el("button", "imp-link", t("Passwords (.csv)"));
    pw.type = "button";
    const bm = el("button", "imp-link", t("Bookmarks (.html)"));
    bm.type = "button";
    files.append(pw, bm);
    const fileResult = el("div", "imp-file-result");
    box.append(files, fileResult);
    pw.addEventListener("click", async () => {
      try {
        const r = await importPasswordFile(chromeWindow());
        if (r) showCsvResult(fileResult, r);
      } catch (e) {
        console.error("[HuneImport] csv", e?.name ?? "error");
        fileResult.replaceChildren(el("p", "imp-error", t("This file could not be read.")));
      }
    });
    bm.addEventListener("click", async () => {
      try {
        const r = await importBookmarksFile(chromeWindow());
        if (r) {
          fileResult.replaceChildren(el("p", "imp-ok", fmt("{n} bookmarks added.", { n: r.added })));
        }
      } catch (e) {
        console.error("[HuneImport] bookmarks file", e?.name ?? "error");
        fileResult.replaceChildren(el("p", "imp-error", t("This file could not be read.")));
      }
    });

    function drawDetail(source) {
      detail.replaceChildren();
      let profile = source.profiles[0];
      if (source.profiles.length > 1) {
        const row = el("div", "imp-profile");
        row.append(el("span", "", t("Profile")));
        row.append(profileChoice(source, (p) => {
          profile = p;
          drawKinds();
        }));
        detail.append(row);
      }
      const kindsBox = el("div", "imp-kinds");
      const historyRow = el("div", "imp-history");
      historyRow.append(el("span", "", t("History to bring")));
      const historySelect = choice(
        HISTORY_RANGES.map(([v, label]) => [v, t(label)]),
        "90",
        t("History to bring"),
      );
      historyRow.append(historySelect);
      const note = el("p", "imp-note");
      const caps = el("p", "imp-note imp-caps");
      const go = el("button", "imp-go", fmt("Import from {name}", { name: source.name }));
      go.type = "button";
      const progress = el("ul", "imp-progress");
      const extBox = el("div", "imp-ext");
      const passwordBox = el("div", "imp-password");
      const iconsBox = el("div", "imp-icons");
      detail.append(caps, kindsBox, historyRow, extBox, note, go, progress, passwordBox, iconsBox);

      function selected() {
        return [...kindsBox.querySelectorAll("input:checked")].map((i) => i.value);
      }
      function updateNote() {
        const wantsCsv = selected().includes("passwords") && profile.csvPasswords;
        note.hidden = !wantsCsv;
        note.textContent = wantsCsv
          ? fmt("Passwords come from a file you export first. {steps} Once the rest is in, a button lets you choose the file.", {
            steps: fmt(EXPORT_STEPS[source.family], { name: source.name }),
          })
          : "";
        go.disabled = selected().length === 0;
        historyRow.hidden = source.family !== "gecko" || !selected().includes("history");
      }
      function drawKinds() {
        kindsBox.replaceChildren();
        caps.textContent = capabilityText(source, profile);
        for (const [kind, label] of KINDS) {
          if (!profile.kinds.includes(kind)) continue;
          const l = el("label", "imp-kind");
          const input = el("input");
          input.type = "checkbox";
          input.value = kind;
          // Everything but form data is on by default.
          input.checked = kind !== "formdata";
          input.addEventListener("change", updateNote);
          l.append(input, el("span", "", t(label)));
          kindsBox.append(l);
        }
        spacesRowsExclusive(source, profile, kindsBox, updateNote);
        updateNote();
        drawExtensions();
      }

      // Extensions (RC6, A10): every one found, the same list as the
      // welcome tour's step; nothing is installed before the click, and
      // each install shows the browser's permissions panel.
      // Only the last draw lands: switching profiles back and forth would
      // otherwise append the list once per switch.
      let extDraw = 0;
      async function drawExtensions() {
        extBox.replaceChildren();
        const mine = ++extDraw;
        const offer = await extensionRows(source, profile);
        if (mine !== extDraw || !offer.length) return;
        extBox.append(
          el("h4", "imp-ext-title", t("Extensions")),
          el("p", "imp-note", t("Install the same ones from addons.mozilla.org. Nothing is installed until you click.")),
        );
        const install = el("button", "imp-go", t("Install the selected extensions"));
        install.type = "button";
        let list = null;
        list = extensionList(offer, source, {
          onChange: () => {
            if (list) install.disabled = list.toInstall().length === 0;
          },
        });
        install.disabled = list.toInstall().length === 0;
        install.addEventListener("click", async () => {
          install.disabled = true;
          const { HuneImportExtensions } = load("resource://hune-modules/HuneImportExtensions.sys.mjs");
          for (const key of list.ticked()) {
            const row = offer.find((r) => r.key === key);
            const input = list.inputs.get(key);
            if (!row?.amoId || input.disabled) continue;
            input.disabled = true;
            const tag = input.closest("li").querySelector(".ext-tag");
            tag.textContent = t("Installing…");
            const result = await HuneImportExtensions.install(
              row.amoId,
              chromeWindow()?.gBrowser?.selectedBrowser,
            );
            tag.textContent = t({
              installed: "Installed",
              already: "Installed",
              cancelled: "Skipped",
              unavailable: "Not on addons.mozilla.org",
            }[result] ?? "Something went wrong.");
          }
          install.disabled = list.toInstall().length === 0;
        });
        extBox.append(list.el, install);
      }
      drawKinds();

      const rows = new Map();
      let anyDone = false;
      const report = (kind, ok, detailText) => {
        let li = rows.get(kind);
        if (!li) {
          li = el("li", "imp-step");
          li.append(el("span", "imp-dot"), el("span", "imp-label", t(KINDS.find(([k]) => k === kind)?.[1] ?? kind)), el("span", "imp-count"));
          rows.set(kind, li);
          progress.append(li);
        }
        li.dataset.state = ok === null ? "running" : ok === "skipped" ? "skipped" : ok ? "done" : "failed";
        if (ok === true) anyDone = true;
        const count = li.querySelector(".imp-count");
        if (ok === null && typeof detailText !== "number") count.textContent = "";
        else if (typeof detailText === "number") count.textContent = detailText.toLocaleString();
        else count.textContent = detailText ?? "";
      };

      go.addEventListener("click", async () => {
        const kinds = selected();
        if (!kinds.length) return;
        go.disabled = true;
        kindsBox.inert = true;
        // One import at a time: the other sources wait.
        list.inert = true;
        progress.replaceChildren();
        rows.clear();
        anyDone = false;
        const win = chromeWindow();
        try {
          if (source.family === "gecko") {
            await runGecko(source, profile, kinds, win, report, {
              historyDays: historySelect.value === "all" ? null : core.HISTORY_DAYS_DEFAULT,
            });
          } else {
            await runChromium(source, profile, kinds, win, report, {
              historyDays: historySelect.value === "all" ? null : core.HISTORY_DAYS_DEFAULT,
            });
          }
        } catch (e) {
          console.error("[HuneImport] run", e?.name ?? "error");
        }
        // Whatever happened above, no step stays spinning.
        for (const [kind, li] of rows) {
          if (li.dataset.state === "running") report(kind, false, t("Something went wrong."));
        }
        try {
          if (kinds.includes("passwords") && profile.csvPasswords) {
            // No file picker here: the step starts as skipped and the button
            // below opens it.
            passwordBox.replaceChildren();
            const step = core.createPasswordStep({
              pick: () => pickPasswordFile(win),
              importCsv: importPasswordPath,
              report,
              text: { skipped: t("Skipped"), unreadable: t("This file could not be read.") },
            });
            const choose = el("button", "imp-delete", t("Choose the passwords file"));
            choose.type = "button";
            choose.addEventListener("click", async () => {
              choose.disabled = true;
              let r = null;
              try {
                r = await step.choose();
              } finally {
                choose.disabled = false;
              }
              if (r) {
                choose.remove();
                showCsvResult(passwordBox, r);
                Services.prefs.setBoolPref("hune.import.done", true);
              }
            });
            passwordBox.append(choose);
          }
          if (anyDone) Services.prefs.setBoolPref("hune.import.done", true);
          if (rows.get("bookmarks")?.dataset.state === "done") offerIcons(iconsBox);
        } finally {
          go.disabled = false;
          kindsBox.inert = false;
          list.inert = false;
          go.textContent = t("Import again");
        }
        recalculateFrecencyInBackground();
      });
    }

    if (sources.length === 1) list.querySelector(".imp-source").click();
    else if (sources.length) {
      // The browser used last is the likely one.
      list.querySelector(".imp-source").click();
    }
    return { sources: sources.length, get chosen() { return chosen; } };
  }

  // The first launch window's step (design/refonte/02-first-launch.html):
  // the browsers as tiles with their own icon, then what to bring as ticked
  // rows. Nothing runs before run(): the welcome's "Import and continue".
  // History: 90 days unless the select says everything. Passwords: unticked;
  // ticked, a button asks for the exported file once the rest is in.
  // Extensions are offered in Settings, Import, where their install can
  // ask its permissions in a browser window.
  const WHAT = ["bookmarks", "history", "cookies", "tabs", "spaces", "passwords"];
  const WHAT_LABELS = {
    bookmarks: "Bookmarks",
    history: "History",
    cookies: "Cookies, to stay signed in",
    tabs: "Open tabs",
    spaces: "Spaces and pinned tabs",
    passwords: "Passwords",
  };

  // RC16: "Change browser" (the tour's button) drops the choice: no tile
  // ticked, no list, nothing imported until a browser is picked again and
  // its button pressed. A new choice after an import asks again; what came
  // in stays, named under the list. `onChange` tells the tour to redraw its
  // buttons.
  async function mountWelcome(box, { onChange } = {}) {
    sweepCopies();
    box.classList.add("hune-import", "ob-import");
    box.replaceChildren(el("p", "imp-wait", t("Looking for browsers…")));
    let sources = [];
    let older = [];
    try {
      ({ shown: sources, hidden: older } = await rankedSources());
    } catch (e) {
      console.error("[HuneImport] list", e);
    }
    box.replaceChildren();
    const list = el("div", "browsers");
    list.setAttribute("role", "radiogroup");
    list.setAttribute("aria-label", t("Import from"));
    const profileRow = el("div", "imp-profile");
    profileRow.hidden = true;
    const what = el("div", "what imp-kinds");
    const passwordBox = el("div", "imp-password");
    box.append(list, profileRow, what, passwordBox);

    const state = { source: null, profile: null, running: false };
    const importedFrom = [];
    const controller = {
      get sources() {
        return sources.length;
      },
      /** Whether a browser is chosen (none after "Change browser"). */
      get chosen() {
        return Boolean(state.source);
      },
      /** Whether this choice of browser and profile was imported. */
      done: false,
      /** Kinds ticked for the chosen browser. */
      selected() {
        return [...what.querySelectorAll("input.check:checked")].map((i) => i.value);
      },
      run,
      clear,
      /** The Extensions step's rows for the chosen browser (RC6, A10). */
      async extensions() {
        return state.source ? await extensionRows(state.source, state.profile) : [];
      },
      /** Draws the list in `box`; { ticked, toInstall }. */
      drawExtensions(box, rows, onChange) {
        const list = extensionList(rows, state.source, { onChange });
        box.replaceChildren(list.el);
        return list;
      },
    };
    if (!sources.length) {
      list.append(el("p", "imp-none", t("No other browser found on this computer.")));
      if (OS === "WINNT") list.append(el("p", "imp-none", t("Arc is looked for in the Packages folder of your local app data.")));
      return controller;
    }

    const rows = new Map();
    // Waiting, running, done or failed, with the count when there is one;
    // the bar under the row follows the state (import.css).
    function setRow(row, rowStateName, detailText) {
      row.dataset.state = rowStateName;
      const count = row.querySelector(".imp-count");
      const n = typeof detailText === "number" ? detailText : NaN;
      row.dataset.count = Number.isFinite(n) ? String(n) : "";
      if (rowStateName === "waiting") count.textContent = t("Waiting");
      else if (Number.isFinite(n)) count.textContent = n.toLocaleString();
      else if (rowStateName === "running" && detailText === undefined) {
        count.textContent = t("Importing…");
      } else count.textContent = detailText ?? "";
    }
    function report(kind, ok, detailText) {
      const row = rows.get(kind);
      if (row) setRow(row, core.rowState(ok), detailText);
    }
    const summary = el("p", "imp-summary");
    summary.setAttribute("role", "status");
    // The icons need the bookmarks: the row is greyed and unticked while
    // they are not brought (none in this browser, or unticked), and takes
    // back the user's choice when they are.
    let iconsRow, iconsInput;
    let iconsWanted = true;
    // A choice made after an import gets a new row: the pass of the import
    // that ran goes on in HuneImportIcons, this list no longer shows it.
    function freshIconsRow() {
      if (iconsRow) iconRows.get(iconsRow)?.();
      iconsRow = iconRow();
      iconsInput = iconsRow.querySelector("input.check");
      iconsInput.checked = iconsWanted;
      iconsInput.addEventListener("change", () => {
        iconsWanted = iconsInput.checked;
        onChange?.();
      });
    }
    freshIconsRow();
    function iconsAllowed(marks) {
      iconsInput.disabled = !marks?.checked;
      iconsInput.checked = !iconsInput.disabled && iconsWanted;
      if (!iconsRow.dataset.state) {
        iconsRow.querySelector(".imp-count").textContent = marks ? "" : (0).toLocaleString();
      }
    }
    box.append(summary);
    function showSummary() {
      const s = core.summarize([...rows.values()].map((r) => ({
        state: r.dataset.state,
        count: r.dataset.count === "" ? NaN : Number(r.dataset.count),
      })));
      summary.textContent = s.failed
        ? fmt("{n} items brought in, {failed} steps failed.", { n: s.items.toLocaleString(), failed: s.failed })
        : s.items
        ? fmt("{n} items brought in.", { n: s.items.toLocaleString() })
        : t("Import finished.");
      summary.dataset.state = s.failed ? "failed" : "done";
    }

    // Passwords come from the browser's own CSV export (RC10, A2): a button
    // on the row, shown only while the row is ticked, picks the file and
    // brings it in. Nothing else says what the file is.
    const DOWNLOAD =
      '<svg class="i s14" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5v7.5M4.8 7.2 8 10.4l3.2-3.2M3 13h10"/></svg>';
    function passwordPicker(source, input, row) {
      const choose = el("button", "btn sm imp-csv-pick");
      choose.type = "button";
      choose.title = fmt(EXPORT_STEPS[source.family], { name: source.name });
      choose.insertAdjacentHTML("afterbegin", DOWNLOAD);
      choose.append(el("span", "", t("Choose the passwords file")));
      choose.hidden = !input.checked;
      input.addEventListener("change", () => {
        choose.hidden = !input.checked;
      });
      choose.addEventListener("click", async () => {
        if (state.running) return;
        choose.disabled = true;
        let r = null;
        try {
          const win = window.browsingContext?.isContent ? chromeWindow() : window;
          r = await core.createPasswordStep({
            pick: () => pickPasswordFile(win),
            importCsv: importPasswordPath,
            report,
            text: { skipped: t("Skipped"), unreadable: t("This file could not be read.") },
          }).choose();
        } finally {
          choose.disabled = false;
        }
        if (r) {
          choose.hidden = true;
          showCsvResult(passwordBox, r);
          showSummary();
          Services.prefs.setBoolPref("hune.import.done", true);
        }
      });
      return choose;
    }

    // Under the list after a new choice: what came in before stays in Hune.
    function showImported(prefix = "") {
      const names = core.importedNames(importedFrom);
      summary.textContent = [prefix, names && fmt("Already imported from {names}.", { names })]
        .filter(Boolean).join(" ");
      delete summary.dataset.state;
    }

    function drawWhat() {
      what.replaceChildren();
      what.hidden = false;
      rows.clear();
      passwordBox.replaceChildren();
      if (controller.done || iconsRow.dataset.state || iconsRow.dataset.phase) {
        freshIconsRow();
      }
      controller.done = false;
      if (importedFrom.length) showImported();
      const { source, profile } = state;
      for (const kind of WHAT) {
        if (!profile.kinds.includes(kind)) continue;
        const row = el("label", "srow imp-kind");
        const input = el("input", "check");
        input.type = "checkbox";
        input.value = kind;
        input.checked = kind !== "passwords";
        input.addEventListener("change", () => onChange?.());
        const main = el("span", "main");
        main.append(el("span", "t", t(WHAT_LABELS[kind])));
        row.append(input, main);
        if (kind === "passwords" && profile.csvPasswords) row.append(passwordPicker(source, input, row));
        if (kind === "history" && source.family === "gecko") {
          row.append(choice(
            HISTORY_RANGES.map(([v, label]) => [v, t(label)]),
            "90",
            t("History to bring"),
            "history-days",
          ));
        }
        const count = el("span", "meta imp-count");
        row.append(count);
        const bar = el("span", "imp-bar");
        bar.append(el("i"));
        row.append(bar);
        if (kind === "tabs") {
          const mine = profile;
          // A Chromium session that cannot be read shows no count: its row
          // says why once the import runs. Read once per profile listed, not
          // at each drawing of the row; the import reads it again.
          if (source.family !== "gecko") profile.sessionCount ??= chromiumSessionRead(source.key, profile.id);
          const found = source.family === "gecko"
            ? sessionTabs(profile.session)
            : profile.sessionCount.then((r) => (r.status === "ok" ? r.tabs : null));
          found.then((tabs) => {
            if (tabs && state.profile === mine && !row.dataset.state) count.textContent = tabs.length.toLocaleString();
          }).catch(() => {});
        }
        rows.set(kind, row);
        what.append(row);
      }
      const marks = rows.get("bookmarks")?.querySelector("input.check");
      marks?.addEventListener("change", () => iconsAllowed(marks));
      spacesRowsExclusive(source, profile, what, () => {
        iconsAllowed(marks);
        onChange?.();
      });
      iconsAllowed(marks);
      what.append(iconsRow);
      what.append(el("p", "imp-note imp-caps", capabilityText(source, profile)));
      onChange?.();
    }

    function pick(source, button) {
      if (state.running) return;
      // The tile already chosen: nothing to redraw (an import that ran
      // keeps its done state, RC10 A5).
      if (state.source === source) return;
      state.source = source;
      state.profile = source.profiles[0];
      for (const b of list.querySelectorAll(".browser")) {
        b.setAttribute("aria-checked", String(b === button));
      }
      profileRow.replaceChildren();
      profileRow.hidden = source.profiles.length < 2;
      if (source.profiles.length > 1) {
        profileRow.append(el("span", "", t("Profile")));
        profileRow.append(profileChoice(source, (p) => {
          state.profile = p;
          drawWhat();
        }));
      }
      drawWhat();
    }

    /** Back to the tiles with none chosen; false while an import runs. */
    function clear() {
      if (!sources.length || state.running) return false;
      state.source = null;
      state.profile = null;
      for (const b of list.querySelectorAll(".browser")) {
        b.setAttribute("aria-checked", "false");
      }
      profileRow.replaceChildren();
      profileRow.hidden = true;
      what.replaceChildren();
      what.hidden = true;
      rows.clear();
      passwordBox.replaceChildren();
      controller.done = false;
      showImported(t("Choose the browser to import from, or continue without importing."));
      list.querySelector(".browser")?.focus();
      onChange?.();
      return true;
    }

    const addTile = (source, before = null) => {
      const b = el("button", "browser");
      b.type = "button";
      b.setAttribute("role", "radio");
      b.dataset.family = source.family;
      b.dataset.key = source.key;
      const logo = el("span", "logo lg");
      logo.append(neutralMark(source.name));
      browserIcon(source.key).then((url) => showLogo(logo, url, source.key, source.name));
      b.append(
        logo,
        el("span", "name", source.name),
        el("span", "s", source.profiles.length > 1
          ? fmt("{n} profiles", { n: source.profiles.length })
          : t("Main profile")),
      );
      if (source.isDefault) {
        b.dataset.default = "true";
        b.append(el("span", "tag", t("Default")));
      }
      b.addEventListener("click", () => pick(source, b));
      list.insertBefore(b, before);
    };
    for (const source of sources) addTile(source);
    // Browsers not used for a while (core.RECENT_USE_DAYS) wait behind a
    // card of their own: nothing is out of reach.
    if (older.length) {
      const more = el("button", "browser-more", t("Show all browsers"));
      more.type = "button";
      more.addEventListener("click", () => {
        for (const source of older) addTile(source, more);
        sources = [...sources, ...older];
        older = [];
        more.remove();
        onChange?.();
      });
      list.append(more);
    }
    // The default browser, else the one used last, is the likely one.
    pick(sources[0], list.querySelector(".browser"));

    /**
     * Imports what is ticked. Passwords come through their own button on
     * the row (RC10, A2), so { passwords } is always false.
     */
    async function run() {
      const icons = controller.selected().includes("icons");
      const kinds = controller.selected().filter((k) => k !== "icons");
      const { source, profile } = state;
      if (!kinds.length || !source || state.running) return { passwords: false };
      state.running = true;
      list.inert = true;
      what.inert = true;
      summary.textContent = "";
      delete summary.dataset.state;
      what.classList.add("running");
      for (const [kind, row] of rows) {
        row.classList.toggle("off", !kinds.includes(kind));
        if (kinds.includes(kind) && !(kind === "passwords" && row.dataset.state)) setRow(row, "waiting");
        else delete row.dataset.state;
      }
      // The Icons row, ticked, waits with the others and its pass starts
      // once the bookmarks are in; unticked, no site is asked for its icon.
      iconsRow.classList.toggle("off", !icons);
      let bookmarksIn = () => {};
      if (icons) {
        offerIcons(iconsRow, { row: true, after: new Promise((ok) => (bookmarksIn = ok)) });
      } else {
        iconRows.get(iconsRow)?.();
        delete iconsRow.dataset.state;
      }
      const win = window.browsingContext?.isContent ? chromeWindow() : null;
      try {
        if (source.family === "gecko") {
          const days = what.querySelector(".history-days")?.value;
          await runGecko(source, profile, kinds.filter((k) => k !== "passwords"), win, report, {
            historyDays: days === "all" ? null : core.HISTORY_DAYS_DEFAULT,
          });
        } else {
          const days = what.querySelector(".history-days")?.value;
          await runChromium(source, profile, kinds, win, report, {
            historyDays: days === "all" ? null : core.HISTORY_DAYS_DEFAULT,
          });
        }
      } catch (e) {
        console.error("[HuneImport] run", e?.name ?? "error");
      }
      for (const [kind, row] of rows) {
        if (row.dataset.state === "running" || (row.dataset.state === "waiting" && kind !== "passwords")) {
          report(kind, false, t("Something went wrong."));
        }
      }
      what.classList.remove("running");
      if ([...rows.values()].some((r) => r.dataset.state === "done")) {
        Services.prefs.setBoolPref("hune.import.done", true);
      }
      showSummary();
      // Counts only, for the checks: what the source's own icons gave.
      iconsRow.dataset.copied = String(lastCopy?.stored ?? 0);
      iconsRow.dataset.copyFailed = String(lastCopy?.failed ?? 0);
      bookmarksIn(rows.get("bookmarks")?.dataset.state === "done");
      recalculateFrecencyInBackground();
      state.running = false;
      list.inert = false;
      what.inert = false;
      controller.done = [...rows.values()].some((r) => r.dataset.state === "done");
      if (controller.done) importedFrom.push(source.name);
      return { passwords: false };
    }
    return controller;
  }

  // The exported file holds every password in clear text: offer to delete it.
  function showCsvResult(box, r) {
    box.querySelector(".imp-csv")?.remove();
    const p = el("div", "imp-csv");
    p.append(el(
      "p",
      "imp-ok",
      fmt("{added} passwords added, {updated} updated.", { added: r.added, updated: r.updated }),
    ));
    const warn = el("p", "imp-warn", t("The exported file still holds your passwords in clear text."));
    const del = el("button", "imp-delete", t("Delete the file"));
    del.type = "button";
    del.addEventListener("click", async () => {
      try {
        await IOUtils.remove(r.path, { ignoreAbsent: true });
        warn.textContent = t("File deleted.");
        del.remove();
      } catch (_) {
        warn.textContent = t("It could not be deleted; remove it yourself.");
      }
    });
    p.append(warn, del);
    box.append(p);
  }

  globalThis.HuneImport = { mount, mountWelcome, geckoSources, chromiumSources, parseIni, offerIcons };
})();
