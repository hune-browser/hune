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

export const HuneDefaultBrowser = {
  /**
   * At each window's start (hune.manifest): Firefox's own "Make default"
   * buttons (about:preferences, Floorp's welcome actor) call
   * ShellService.setDefaultBrowser, which would run the missing NSIS
   * helper; on Windows they open the same Settings page as Hune's pages.
   */
  startup() {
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
      ShellService.setDefaultBrowser(false).catch((e) =>
        console.error(`[hune-default] ${e}`)
      );
      return;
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
