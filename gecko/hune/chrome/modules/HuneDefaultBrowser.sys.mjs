// SPDX-License-Identifier: MPL-2.0
//
// "Make Hune the default browser" in the welcome and settings pages.
// Windows lets only the user choose a default browser: Hune opens Settings >
// Default apps on its own entry, which the installer registers
// (hune/installer/hune.iss: RegisteredApplications "Hune", a
// StartMenuInternet key whose command is this hune.exe).
//
// Firefox's call (nsIShellService.setDefaultBrowser) is not used: it runs
// uninstall\helper.exe, the runtime's NSIS helper, which would register the
// runtime's own names for an executable Hune does not have. The package
// leaves that helper out (hune/apply.ts, UNUSED_FILES), so the call fails.
// Checking whether Hune is the default still uses the shell service.
//
// Linux and macOS have no registration: Gecko's ShellService sets the
// default there (GIO's mimeapps.list, which matches the desktop entry whose
// command is this binary; macOS asks the user to confirm). A Flatpak cannot
// set the host's default from its sandbox: the user picks Hune in the
// system's own settings.
//
// The registration's document icons are also put right here at launch
// (fixFileIcons): only the installer writes them, an in-app update does not.

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  AppConstants: "resource://gre/modules/AppConstants.sys.mjs",
});

const REGISTERED = "Software\\RegisteredApplications";
const CLIENT = "Software\\Clients\\StartMenuInternet\\Hune";
/** The icons hune.iss gives Hune's document types, next to hune.exe. */
const DOCUMENT_ICONS = { HuneHTML: "hune-html.ico", HunePDF: "hune-pdf.ico" };

function readString(root, key, name) {
  const reg = Cc["@mozilla.org/windows-registry-key;1"].createInstance(
    Ci.nsIWindowsRegKey,
  );
  try {
    reg.open(root, key, Ci.nsIWindowsRegKey.ACCESS_READ);
  } catch {
    return null;
  }
  try {
    return reg.hasValue(name) ? reg.readStringValue(name) : null;
  } finally {
    reg.close();
  }
}

/** Tells Windows that file type icons changed: Explorer draws them again. */
function notifyFileTypesChanged() {
  const { ctypes } = ChromeUtils.importESModule(
    "resource://gre/modules/ctypes.sys.mjs",
  );
  const shell32 = ctypes.open("shell32.dll");
  try {
    shell32.declare(
      "SHChangeNotify",
      ctypes.winapi_abi,
      ctypes.void_t,
      ctypes.long,
      ctypes.unsigned_int,
      ctypes.voidptr_t,
      ctypes.voidptr_t,
    )(0x08000000, 0, null, null); // SHCNE_ASSOCCHANGED, SHCNF_IDLIST
  } finally {
    shell32.close();
  }
}

let shellPatched = false;
let environmentCleaned = false;

/**
 * Linux: what the tarball's `hune` command (hune/linux/hune) sets for this
 * Gecko alone leaves the environment, so programs opened from Hune do not get
 * it (a Firefox would look for its profile elsewhere, and take `hune` for its
 * own command). Put back for a restart. Gecko asks for MOZ_LEGACY_HOME again
 * only to make folders it does not have yet: without it the profile's paths
 * stay the same, an empty ~/Hune is the worst it can do.
 */
function cleanEnvironment() {
  if (environmentCleaned || lazy.AppConstants.platform !== "linux") return;
  environmentCleaned = true;
  const env = Services.env;
  const mine = [];
  if (env.get("HUNE_LEGACY_HOME")) {
    mine.push("MOZ_LEGACY_HOME", "HUNE_LEGACY_HOME");
  }
  const command = Services.dirsvc.get("XREExeF", Ci.nsIFile).parent;
  command.append("hune");
  if (env.get("MOZ_APP_LAUNCHER") === command.path) {
    // The shell service reads it once, when first made: before it goes.
    Cc["@mozilla.org/browser/shell-service;1"].getService(Ci.nsIShellService);
    mine.push("MOZ_APP_LAUNCHER");
  }
  if (!mine.length) return;
  const values = mine.map((name) => [name, env.get(name)]);
  for (const name of mine) env.set(name, "");
  Services.obs.addObserver((_subject, _topic, data) => {
    if (data !== "restart") return;
    for (const [name, value] of values) env.set(name, value);
  }, "quit-application");
}

export const HuneDefaultBrowser = {
  /**
   * At each window's start (hune.manifest): Firefox's own "Make default"
   * buttons (about:preferences, Floorp's welcome actor) call
   * ShellService.setDefaultBrowser, which would run the missing NSIS
   * helper; on Windows they open the same Settings page as Hune's pages.
   */
  startup() {
    cleanEnvironment();
    if (shellPatched || lazy.AppConstants.platform !== "win") return;
    shellPatched = true;
    const { ShellService } = ChromeUtils.importESModule(
      "moz-src:///browser/components/shell/ShellService.sys.mjs",
    );
    ShellService.setDefaultBrowser = async () => {
      HuneDefaultBrowser.openSettings();
    };
  },

  /**
   * At idle startup (hune.manifest), #153: installers before 1.0.4 gave PDF
   * and HTML files Hune's app icon ("<folder>\\hune.exe,0"), and an in-app
   * update leaves the registry as it was. Only that exact old value is
   * replaced, only for the current user's own install (HKCU): an install for
   * all users, another copy's keys and an icon the user picked stay.
   */
  fixFileIcons() {
    if (this.registration() !== "user") return;
    const exe = Services.dirsvc.get("XREExeF", Ci.nsIFile);
    const old = `${exe.path},0`.toLowerCase();
    const root = Ci.nsIWindowsRegKey.ROOT_KEY_CURRENT_USER;
    let fixed = false;
    for (const [type, name] of Object.entries(DOCUMENT_ICONS)) {
      const key = `Software\\Classes\\${type}\\DefaultIcon`;
      if (readString(root, key, "")?.toLowerCase() !== old) continue;
      const icon = exe.parent;
      icon.append(name);
      if (!icon.exists()) continue;
      const reg = Cc["@mozilla.org/windows-registry-key;1"].createInstance(
        Ci.nsIWindowsRegKey,
      );
      reg.open(root, key, Ci.nsIWindowsRegKey.ACCESS_WRITE);
      try {
        reg.writeStringValue("", icon.path);
      } finally {
        reg.close();
      }
      fixed = true;
    }
    if (!fixed) return;
    notifyFileTypesChanged();
    console.info("[hune-icons] document icons set, Windows told");
  },

  /**
   * Where the installer registered this very hune.exe: "user" (HKCU),
   * "machine" (HKLM), or "" (a portable copy, another install, or not
   * Windows).
   */
  registration() {
    if (lazy.AppConstants.platform !== "win") return "";
    const exe = Services.dirsvc.get("XREExeF", Ci.nsIFile).path.toLowerCase();
    for (
      const [scope, root] of [
        ["user", Ci.nsIWindowsRegKey.ROOT_KEY_CURRENT_USER],
        ["machine", Ci.nsIWindowsRegKey.ROOT_KEY_LOCAL_MACHINE],
      ]
    ) {
      if (readString(root, REGISTERED, "Hune") !== `${CLIENT}\\Capabilities`) {
        continue;
      }
      const command = readString(root, `${CLIENT}\\shell\\open\\command`, "");
      if (command?.replaceAll('"', "").trim().toLowerCase() === exe) {
        return scope;
      }
    }
    return "";
  },

  /** Whether "Make default" can do something in this copy. */
  canMakeDefault() {
    if (lazy.AppConstants.platform === "win") return this.registration() !== "";
    return !Services.env.exists("FLATPAK_ID");
  },

  /**
   * The same, with what came of it; never rejects. "done": Hune is the
   * default. "asked": the system now asks the user (Windows' Default apps
   * page, macOS' confirmation), nothing to know yet. "failed": the system
   * refused or the call failed. "impossible": this copy cannot (a portable
   * Windows copy, a Flatpak).
   */
  async makeDefault() {
    if (!this.canMakeDefault()) return "impossible";
    try {
      await this.openSettings();
      if (lazy.AppConstants.platform !== "linux") return "asked";
      const { ShellService } = ChromeUtils.importESModule(
        "moz-src:///browser/components/shell/ShellService.sys.mjs",
      );
      return ShellService.isDefaultBrowser(false, false) ? "done" : "failed";
    } catch (e) {
      console.error(`[hune-default] ${e}`);
      return "failed";
    }
  },

  /**
   * Windows: opens Settings > Default apps on Hune's entry. Elsewhere: asks
   * the system to make Hune the default. Throws when this copy cannot: not
   * registered (there would be nothing to pick there), or a Flatpak.
   *
   * The address goes to Windows' own handler for ms-settings: (the external
   * protocol service, which calls ShellExecute), not to explorer.exe as an
   * argument: Explorer cut it at "=" and opened the folder "Hune" next to
   * hune.exe, the install's own hune\ folder (bugs-coeur B2).
   */
  openSettings() {
    if (lazy.AppConstants.platform !== "win") {
      if (!this.canMakeDefault()) {
        throw new Error(
          "a Flatpak cannot set the default: pick Hune in the system's settings",
        );
      }
      const { ShellService } = ChromeUtils.importESModule(
        "moz-src:///browser/components/shell/ShellService.sys.mjs",
      );
      const asked = ShellService.setDefaultBrowser(false);
      asked.catch((e) => console.error(`[hune-default] ${e}`));
      return asked;
    }
    const scope = this.registration();
    if (!scope) {
      throw new Error("this copy of Hune is not installed (no registration)");
    }
    const handler = Cc["@mozilla.org/uriloader/external-protocol-service;1"]
      .getService(Ci.nsIExternalProtocolService)
      .getProtocolHandlerInfo("ms-settings");
    handler.preferredAction = Ci.nsIHandlerInfo.useSystemDefault;
    handler.alwaysAskBeforeHandling = false;
    handler.launchWithURI(Services.io.newURI(settingsAddress(scope)));
  },
};

/** Settings > Default apps on Hune's entry, for a "user" or "machine" install. */
export function settingsAddress(scope) {
  const param = scope === "user" ? "registeredAppUser" : "registeredAppMachine";
  return `ms-settings:defaultapps?${param}=Hune`;
}
